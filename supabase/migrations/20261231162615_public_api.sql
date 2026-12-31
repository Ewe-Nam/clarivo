-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- public API (RPC)
create function public.record_transaction(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user();
begin
  if p->>'kind' in ('opening_balance','reversal') then raise exception 'Not a user transaction kind' using errcode = '22023'; end if;
  if not app.within_limit(u, 'write', 120, '1 minute') then
    raise exception 'Too many entries at once' using errcode = '54000'; end if;
  return app.record(u, p);
end $$;

create function public.reverse_transaction(p_id uuid, p_reason text, p_client_ref uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user(); v uuid;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason' using errcode = '22023'; end if;
  v := app.reverse(u, p_id, p_reason, p_client_ref);
  perform app.assert_state(u);
  return v;
end $$;

-- Reverse and replace in one database transaction: both happen or neither does.
create function public.correct_transaction(p_id uuid, p jsonb, p_reason text, p_reversal_ref uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user(); v_old_kind text; v_new uuid; v_occ uuid;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason' using errcode = '22023'; end if;
  select kind into v_old_kind from public.transactions where id = p_id and user_id = u;
  if (v_old_kind = 'opening_balance') <> (p->>'kind' = 'opening_balance') then
    raise exception 'An opening balance can only be corrected to an opening balance' using errcode = '22023'; end if;
  select id into v_occ from public.recurring_occurrences where transaction_id = p_id and user_id = u;
  perform app.reverse(u, p_id, p_reason, p_reversal_ref);
  v_new := app.record(u, p, p_id);
  if v_occ is not null then
    update public.recurring_occurrences set status = 'paid', transaction_id = v_new where id = v_occ; end if;
  update public.attachments set transaction_id = v_new where transaction_id = p_id and user_id = u;
  perform app.assert_state(u);
  return v_new;
end $$;

create function public.create_account(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user(); v_id uuid := (p->>'id')::uuid;   -- client-generated id = idempotency
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  if v_id is null then raise exception 'id is required' using errcode = '22023'; end if;
  if exists (select 1 from public.accounts where id = v_id and user_id = u) then return v_id; end if;
  insert into public.accounts (id, user_id, name, type, currency, institution_code, last4, credit_limit_minor)
    values (v_id, u, p->>'name', p->>'type', p->>'currency', p->>'institution_code', p->>'last4', (p->>'credit_limit_minor')::bigint);
  if p->>'type' in ('loan','receivable') then
    insert into public.debts (account_id, user_id, counterparty, annual_rate_pct, start_on, due_on, instalment_minor)
      values (v_id, u, p->>'counterparty', (p->>'annual_rate_pct')::numeric, coalesce((p->>'start_on')::date, current_date),
              (p->>'due_on')::date, (p->>'instalment_minor')::bigint);
  end if;
  if p ? 'opening' then
    perform app.record(u, (p->'opening') || jsonb_build_object('kind', 'opening_balance', 'account_id', v_id)); end if;
  perform app.assert_state(u);
  return v_id;
end $$;

create function public.archive_account(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user();
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  if (select coalesce(sum(amount_minor), 0) from public.postings where account_id = p_id and user_id = u) <> 0 then
    raise exception 'Move the remaining balance out first' using errcode = '22023'; end if;
  update public.accounts set archived_at = now() where id = p_id and user_id = u and archived_at is null;
end $$;

-- Earmark money already sitting in an account. No transaction: nothing moved.
create function public.allocate_to_goal(p_goal uuid, p_account uuid, p_amount bigint, p_client_ref uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user(); g record; a record; o record;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select * into o from public.goal_allocations where user_id = u and client_ref = p_client_ref;
  if found then
    if (o.goal_id, o.account_id, o.amount_minor) is distinct from (p_goal, p_account, p_amount) then
      raise exception 'client_ref was already used for a different request' using errcode = '23505'; end if;
    return;
  end if;
  select * into g from public.goals where id = p_goal and user_id = u and status = 'active';
  if not found then raise exception 'Goal not found' using errcode = 'P0002'; end if;
  select * into a from public.accounts where id = p_account and user_id = u and class = 'asset' and archived_at is null;
  if not found then raise exception 'Account not found' using errcode = 'P0002'; end if;
  if a.currency <> g.currency then raise exception 'Goal and account currencies differ' using errcode = '22023'; end if;
  insert into public.goal_allocations (user_id, goal_id, account_id, amount_minor, client_ref) values (u, p_goal, p_account, p_amount, p_client_ref);
  if (select sum(amount_minor) from public.goal_allocations where goal_id = p_goal and account_id = p_account) < 0 then
    raise exception 'The goal does not hold that much here' using errcode = '22023'; end if;
  if p_amount > 0 and (select coalesce(sum(amount_minor), 0) from public.goal_allocations where account_id = p_account)
     > (select coalesce(sum(amount_minor), 0) from public.postings where account_id = p_account) then
    raise exception 'Not enough unallocated money in that account' using errcode = '22023'; end if;
end $$;

create function public.settle_occurrence(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user(); o record; v uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select * into o from public.recurring_occurrences where id = p_id and user_id = u;
  if not found then raise exception 'Bill not found' using errcode = 'P0002'; end if;
  if o.status = 'paid' then return o.transaction_id; end if;
  if p->>'kind' not in ('income','expense','transfer') then raise exception 'Not a recurring kind' using errcode = '22023'; end if;
  v := app.record(u, p || '{"source":"recurring"}');
  update public.recurring_occurrences set status = 'paid', transaction_id = v where id = p_id;
  return v;
end $$;

create function public.skip_occurrence(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.recurring_occurrences set status = 'skipped' where id = p_id and user_id = app.require_user() and status = 'due';
end $$;

create function public.set_base_currency(p_code char(3)) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user();
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  if exists (select 1 from public.transactions where user_id = u) then
    raise exception 'The main currency is fixed once transactions exist' using errcode = '22023'; end if;
  update public.profiles set base_currency = p_code where user_id = u;
end $$;

-- For server actions that do their work outside the database. The limits live here, not in the caller.
create function public.check_rate_limit(p_action text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user();
begin
  return case p_action when 'upload' then app.within_limit(u, p_action, 30, '1 hour')
                       when 'export' then app.within_limit(u, p_action, 5, '1 hour')
                       when 'delete_account' then app.within_limit(u, p_action, 3, '1 day')
                       else false end;
end $$;

-- Events the database cannot see for itself. Fixed list, no free text.
create function public.log_security_event(p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid := app.require_user();
begin
  if p_action not in ('sign_in','sign_out_everywhere','password_changed','email_changed','mfa_enabled','mfa_disabled','export') then
    raise exception 'Unknown event' using errcode = '22023'; end if;
  perform app.audit(u, p_action, 'session', null);
end $$;
