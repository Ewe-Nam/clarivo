-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- row level security and grants
do $$ declare t text; begin
  foreach t in array array['profiles','accounts','categories','goals','transactions','postings','goal_allocations','exchange_rates',
    'debts','budgets','budget_lines','recurring_rules','recurring_occurrences','attachments','notifications','deletion_requests','audit_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy own_read on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy open_session on public.%I as restrictive for all to authenticated using ((select app.session_ok())) with check ((select app.session_ok()))', t);
  end loop;
  foreach t in array array['currencies','institutions','category_templates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy read_all on public.%I for select to authenticated using (true)', t);
  end loop;
  -- Plain configuration the user may write directly. Everything else goes through a function.
  foreach t in array array['categories','goals','budgets','budget_lines','recurring_rules','exchange_rates'] loop
    execute format('create policy own_insert on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy own_update on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy own_delete on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
    execute format('grant insert, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['profiles','accounts','transactions','debts','notifications'] loop
    execute format('create policy own_update on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
grant update (parent_id, name, icon, sort_order, archived_at) on public.categories to authenticated;
grant update (name, target_minor, target_date, status) on public.goals to authenticated;
grant update (limit_minor) on public.budget_lines to authenticated;
grant update (name, account_id, to_account_id, category_id, amount_minor, frequency, every, anchor_on, ends_on, auto_post, remind_days_before, paused_at) on public.recurring_rules to authenticated;
grant update (rate) on public.exchange_rates to authenticated;
grant update (display_name, country, locale, timezone, week_starts_on, hide_amounts, notification_prefs, onboarded_at) on public.profiles to authenticated;
grant update (name, institution_code, last4, credit_limit_minor, sort_order) on public.accounts to authenticated;
grant update (payee, note) on public.transactions to authenticated;
grant update (counterparty, annual_rate_pct, due_on, instalment_minor, note) on public.debts to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy own_insert on public.deletion_requests for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_delete on public.deletion_requests for delete to authenticated using (user_id = (select auth.uid()));
grant insert (user_id), delete on public.deletion_requests to authenticated;   -- cannot shorten the grace period

create policy own_insert on public.attachments for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on public.attachments for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_delete on public.attachments for delete to authenticated using (user_id = (select auth.uid()));
grant insert, delete, update (transaction_id) on public.attachments to authenticated;

revoke all on public.account_balances, public.live_transactions from anon, authenticated;
grant select on public.account_balances, public.live_transactions to authenticated;

revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.session_ok(), app.is_purging() to authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.record_transaction(jsonb), public.reverse_transaction(uuid, text, uuid), public.correct_transaction(uuid, jsonb, text, uuid),
  public.create_account(jsonb), public.archive_account(uuid), public.allocate_to_goal(uuid, uuid, bigint, uuid),
  public.settle_occurrence(uuid, jsonb), public.skip_occurrence(uuid), public.set_base_currency(char),
  public.check_rate_limit(text), public.log_security_event(text),
  public.period_summary(date, date), public.spending_by_category(date, date), public.net_worth(date) to authenticated;
grant execute on function public.purge_user(uuid) to service_role;

-- New functions start closed. Without this, Postgres lets everyone run each new function.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public;
alter default privileges revoke execute on functions from public;
