-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- reads (run as the caller, so RLS applies)
create view public.account_balances with (security_invoker = true) as
  select a.id as account_id, a.user_id, a.currency, a.class, a.is_liquid,
         coalesce(p.bal, 0)::bigint as balance_minor,
         coalesce(p.base, 0)::bigint as book_base_minor,
         coalesce(g.held, 0)::bigint as allocated_minor
  from public.accounts a
  left join lateral (select sum(amount_minor) bal, sum(base_minor) base from public.postings where account_id = a.id) p on true
  left join lateral (select sum(amount_minor) held from public.goal_allocations where account_id = a.id) g on true;

-- What the user sees: reversed originals and their reversals are hidden; history still holds both.
create view public.live_transactions with (security_invoker = true) as
  select t.* from public.transactions t
  where t.kind <> 'reversal' and not exists (select 1 from public.transactions r where r.reverses_id = t.id);

create function public.period_summary(p_from date, p_to date)
returns table (income_minor bigint, expense_minor bigint, net_minor bigint, savings_rate_bp int)
language sql stable security invoker set search_path = '' as $$
  with s as (
    select coalesce(-sum(p.base_minor) filter (where c.kind = 'income'), 0)::bigint i,
           coalesce(sum(p.base_minor) filter (where c.kind = 'expense'), 0)::bigint e
    from public.postings p join public.categories c on c.id = p.category_id
    where p.user_id = (select auth.uid()) and p.category_id is not null and p.occurred_on between p_from and p_to)
  select i, e, i - e, case when i > 0 then round((i - e)::numeric * 10000 / i)::int end from s $$;

create function public.spending_by_category(p_from date, p_to date)
returns table (category_id uuid, parent_id uuid, amount_minor bigint, transaction_count bigint)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.parent_id, sum(p.base_minor)::bigint,
         count(distinct p.transaction_id) filter (where exists (select 1 from public.live_transactions l where l.id = p.transaction_id))
  from public.postings p join public.categories c on c.id = p.category_id
  where p.user_id = (select auth.uid()) and p.category_id is not null
    and c.kind = 'expense' and p.occurred_on between p_from and p_to
  group by c.id, c.parent_id having sum(p.base_minor) <> 0 $$;

-- Foreign balances use the newest rate on or before the date; without one, the booked value, flagged.
create function public.net_worth(p_as_of date)
returns table (assets_minor bigint, liabilities_minor bigint, net_minor bigint, liquid_minor bigint, uses_booked_rate boolean)
language sql stable security invoker set search_path = '' as $$
  with me as (select p.base_currency, c.exponent from public.profiles p join public.currencies c on c.code = p.base_currency
              where p.user_id = (select auth.uid())),
  bal as (select a.id, a.currency, a.is_liquid, sum(p.amount_minor) amt, sum(p.base_minor) base
          from public.accounts a join public.postings p on p.account_id = a.id
          where a.user_id = (select auth.uid()) and p.occurred_on <= p_as_of group by a.id),
  val as (select b.*, r.rate is null and b.currency <> me.base_currency and b.amt <> 0 as booked,
            case when b.currency = me.base_currency then b.amt
                 when r.rate is not null then round(b.amt * r.rate * power(10::numeric, me.exponent - cu.exponent))
                 else b.base end v
          from bal b cross join me join public.currencies cu on cu.code = b.currency
          left join lateral (select rate from public.exchange_rates x where x.user_id = (select auth.uid())
             and x.currency = b.currency and x.as_of <= p_as_of order by x.as_of desc limit 1) r on true)
  select coalesce(sum(v) filter (where v > 0), 0)::bigint, coalesce(-sum(v) filter (where v < 0), 0)::bigint,
         coalesce(sum(v), 0)::bigint, coalesce(sum(v) filter (where is_liquid), 0)::bigint, coalesce(bool_or(booked), false)
  from val $$;

-- server-only functions
create function public.purge_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.deletion_requests where user_id = p_user and execute_after <= now()) then
    raise exception 'No deletion is due for this user' using errcode = '22023'; end if;
  perform set_config('app.purging', 'on', true);
  delete from public.attachments where user_id = p_user;
  delete from public.notifications where user_id = p_user;
  delete from public.recurring_rules where user_id = p_user;      -- cascades to occurrences
  delete from public.budgets where user_id = p_user;              -- cascades to lines
  delete from public.goal_allocations where user_id = p_user;
  delete from public.postings where user_id = p_user;
  delete from public.transactions where user_id = p_user;
  delete from public.goals where user_id = p_user;
  delete from public.debts where user_id = p_user;
  delete from public.accounts where user_id = p_user;
  delete from public.categories where user_id = p_user;
  delete from public.exchange_rates where user_id = p_user;
  delete from public.deletion_requests where user_id = p_user;
  delete from public.audit_events where user_id = p_user;
  delete from app.rate_limits where key like p_user::text || ':%';
  delete from public.profiles where user_id = p_user;
  perform set_config('app.purging', 'off', true);
end $$;

-- New sign-ups get a profile and their own copy of the default categories.
create function app.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.categories (user_id, kind, name, icon, template_code, sort_order)
    select new.id, kind, name, icon, code, sort_order from public.category_templates where parent_code is null;
  insert into public.categories (user_id, parent_id, kind, name, icon, template_code, sort_order)
    select new.id, c.id, t.kind, t.name, t.icon, t.code, t.sort_order
    from public.category_templates t join public.categories c on c.template_code = t.parent_code and c.user_id = new.id;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.handle_new_user();
