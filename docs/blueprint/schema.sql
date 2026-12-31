-- Clarivo: the approved database design, kept for reference. The migrations in supabase/migrations are now the
-- source of truth: change the database there, never here.
-- Target: Supabase Postgres 17. Companion documents: 05-database.md and 08-accounting-rules.md.
--
-- Conventions
--   * Money is bigint in minor units (pesewas, cents). Never float, never numeric amounts.
--   * Postings are signed: debit > 0, credit < 0. Every transaction sums to zero in base currency.
--   * Every user-owned table carries user_id, and child rows use composite foreign keys
--     (id, user_id), so a row can never point at another user's row even if application code is wrong.
--   * The ledger is written only by functions in this file. Signed-in users can only read it.

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

-- ============================================================ 1. reference data
create table public.currencies (
  code char(3) primary key check (code ~ '^[A-Z]{3}$'),
  name text not null,
  symbol text not null,
  exponent smallint not null check (exponent between 0 and 4)
);

create table public.institutions (
  code text primary key,
  name text not null,
  country char(2) not null,
  kind text not null check (kind in ('bank','mobile_money','other')),
  is_active boolean not null default true
);

create table public.category_templates (
  code text primary key,
  parent_code text references public.category_templates(code),
  kind text not null check (kind in ('income','expense')),
  name text not null,
  icon text not null,
  sort_order int not null default 0
);

-- ============================================================ 2. people
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete restrict,
  display_name text check (length(display_name) between 1 and 80),
  country char(2) not null default 'GH',
  base_currency char(3) not null default 'GHS' references public.currencies(code),
  locale text not null default 'en-GH',
  timezone text not null default 'Africa/Accra',
  week_starts_on smallint not null default 1 check (week_starts_on between 0 and 6),
  hide_amounts boolean not null default false,
  notification_prefs jsonb not null default '{"bills":true,"budgets":true,"goals":true}',
  onboarded_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============================================================ 3. accounts and categories
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  type text not null check (type in
    ('cash','mobile_money','bank_current','bank_savings','susu','investment','receivable','credit_card','loan')),
  class text generated always as
    (case when type in ('credit_card','loan') then 'liability' else 'asset' end) stored,
  is_liquid boolean generated always as
    (type in ('cash','mobile_money','bank_current','bank_savings')) stored,
  currency char(3) not null references public.currencies(code),
  institution_code text references public.institutions(code),
  last4 text check (last4 ~ '^[0-9]{4}$'),
  credit_limit_minor bigint check (credit_limit_minor is null or (credit_limit_minor > 0 and type = 'credit_card')),
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index accounts_name on public.accounts (user_id, lower(name)) where archived_at is null;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  parent_id uuid,
  kind text not null check (kind in ('income','expense')),
  name text not null check (length(trim(name)) between 1 and 40),
  icon text not null default 'circle',
  template_code text references public.category_templates(code),
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (parent_id, user_id) references public.categories(id, user_id),
  check (parent_id is distinct from id)
);
create unique index categories_name on public.categories
  (user_id, kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'), lower(name)) where archived_at is null;
create index categories_parent on public.categories (parent_id, user_id);

-- ============================================================ 4. goals
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  target_minor bigint not null check (target_minor between 1 and 10000000000000),
  currency char(3) not null references public.currencies(code),
  target_date date,
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index goals_user on public.goals (user_id);

-- ============================================================ 5. ledger
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  kind text not null check (kind in
    ('opening_balance','income','expense','transfer','savings_contribution','savings_withdrawal',
     'debt_disbursement','debt_repayment','refund','adjustment','reversal')),
  occurred_on date not null check (occurred_on >= date '1970-01-01'),
  recorded_at timestamptz not null default now(),
  payee text check (length(payee) <= 80),
  note text check (length(note) <= 500),
  external_ref text check (length(external_ref) <= 64),   -- e.g. a MoMo transaction ID
  source text not null default 'manual' check (source in ('manual','natural_language','recurring','import')),
  client_ref uuid not null,                                -- idempotency key
  request_hash text not null,
  goal_id uuid,
  refund_of uuid,
  reverses_id uuid,
  corrects_id uuid,                                        -- replacement points at what it replaces
  reason text check (length(reason) <= 200),
  created_xid xid8 not null default pg_current_xact_id(),  -- seals the postings to one db transaction
  unique (id, user_id),
  unique (user_id, client_ref),
  foreign key (goal_id, user_id) references public.goals(id, user_id),
  foreign key (refund_of, user_id) references public.transactions(id, user_id),
  foreign key (reverses_id, user_id) references public.transactions(id, user_id),
  foreign key (corrects_id, user_id) references public.transactions(id, user_id),
  check ((kind = 'reversal') = (reverses_id is not null)),
  check ((kind = 'refund') = (refund_of is not null))
);
create unique index transactions_reversed_once on public.transactions (reverses_id) where reverses_id is not null;
create unique index transactions_corrected_once on public.transactions (corrects_id) where corrects_id is not null;
create index transactions_feed on public.transactions (user_id, occurred_on desc, recorded_at desc, id);
create index transactions_refund_of on public.transactions (refund_of) where refund_of is not null;
create index transactions_goal on public.transactions (goal_id) where goal_id is not null;
create index transactions_external_ref on public.transactions (user_id, external_ref) where external_ref is not null;

create table public.postings (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  transaction_id uuid not null,
  occurred_on date not null,          -- copied from the transaction for index-only period queries
  account_id uuid,
  category_id uuid,
  system_code text check (system_code in ('opening','adjustment')),
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 10000000000000),
  currency char(3) not null references public.currencies(code),
  base_minor bigint not null check (abs(base_minor) <= 10000000000000),
  foreign key (transaction_id, user_id) references public.transactions(id, user_id),
  foreign key (account_id, user_id) references public.accounts(id, user_id),
  foreign key (category_id, user_id) references public.categories(id, user_id),
  check (num_nonnulls(account_id, category_id, system_code) = 1)
);
create index postings_transaction on public.postings (transaction_id, user_id);
create index postings_account on public.postings (account_id, occurred_on) include (amount_minor, base_minor);
create index postings_category on public.postings (user_id, occurred_on, category_id) include (base_minor)
  where category_id is not null;

create table public.goal_allocations (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  goal_id uuid not null,
  account_id uuid not null,           -- the money stays in this account; this row earmarks it
  transaction_id uuid,                -- set when the earmark came with a transfer
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 10000000000000),
  client_ref uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, client_ref),
  foreign key (goal_id, user_id) references public.goals(id, user_id),
  foreign key (account_id, user_id) references public.accounts(id, user_id),
  foreign key (transaction_id, user_id) references public.transactions(id, user_id)
);
create index goal_allocations_goal on public.goal_allocations (goal_id) include (amount_minor);
create index goal_allocations_account on public.goal_allocations (account_id) include (amount_minor);
create index goal_allocations_transaction on public.goal_allocations (transaction_id) where transaction_id is not null;

create table public.exchange_rates (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  currency char(3) not null references public.currencies(code),
  as_of date not null,
  rate numeric(20,10) not null check (rate > 0),  -- base-currency units for 1 unit of `currency`
  unique (user_id, currency, as_of)
);

-- ============================================================ 6. debts, budgets, bills
create table public.debts (
  account_id uuid primary key,        -- a 'loan' (I owe) or 'receivable' (owed to me) account
  user_id uuid not null,
  counterparty text not null check (length(trim(counterparty)) between 1 and 80),
  annual_rate_pct numeric(7,4) check (annual_rate_pct >= 0),
  start_on date not null,
  due_on date,
  instalment_minor bigint check (instalment_minor > 0),
  note text check (length(note) <= 500),
  foreign key (account_id, user_id) references public.accounts(id, user_id),
  check (due_on >= start_on)
);
create index debts_user on public.debts (user_id);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  month date not null check (extract(day from month) = 1),
  created_at timestamptz not null default now(),
  unique (user_id, month),
  unique (id, user_id)
);

create table public.budget_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  budget_id uuid not null,
  category_id uuid not null,
  limit_minor bigint not null check (limit_minor between 1 and 10000000000000),  -- base currency
  unique (budget_id, category_id),
  foreign key (budget_id, user_id) references public.budgets(id, user_id) on delete cascade,
  foreign key (category_id, user_id) references public.categories(id, user_id)
);
create index budget_lines_category on public.budget_lines (category_id, user_id);

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null check (kind in ('income','expense','transfer')),
  account_id uuid not null,
  to_account_id uuid,
  category_id uuid,
  amount_minor bigint check (amount_minor between 1 and 10000000000000),  -- null: amount varies
  frequency text not null check (frequency in ('weekly','monthly','yearly')),
  every int not null default 1 check (every between 1 and 52),
  anchor_on date not null,            -- date n = anchor + n * every * frequency; never chained, so 31 Jan does not drift
  ends_on date,
  auto_post boolean not null default false,
  remind_days_before smallint not null default 3 check (remind_days_before between 0 and 30),
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts(id, user_id),
  foreign key (to_account_id, user_id) references public.accounts(id, user_id),
  foreign key (category_id, user_id) references public.categories(id, user_id),
  check ((kind = 'transfer') = (to_account_id is not null)),
  check ((kind = 'transfer') = (category_id is null)),
  check (not auto_post or amount_minor is not null),
  check (ends_on >= anchor_on)
);
create index recurring_rules_user on public.recurring_rules (user_id);

create table public.recurring_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  rule_id uuid not null,
  due_on date not null,
  status text not null default 'due' check (status in ('due','paid','skipped')),
  transaction_id uuid,
  unique (rule_id, due_on),           -- the scheduler can run twice without posting twice
  foreign key (rule_id, user_id) references public.recurring_rules(id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions(id, user_id),
  check ((status = 'paid') = (transaction_id is not null))
);
create index recurring_occurrences_due on public.recurring_occurrences (user_id, due_on) where status = 'due';
create index recurring_occurrences_transaction on public.recurring_occurrences (transaction_id) where transaction_id is not null;

-- ============================================================ 7. attachments, notifications, privacy, audit
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  transaction_id uuid,                -- null until the transaction is saved; orphans are swept after 24 h
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  foreign key (transaction_id, user_id) references public.transactions(id, user_id),
  check (storage_path like user_id::text || '/%')
);
create index attachments_user on public.attachments (user_id);
create index attachments_transaction on public.attachments (transaction_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete restrict,
  kind text not null check (kind in ('bill_due','bill_overdue','budget_80','budget_100','goal_reached','security','system')),
  title text not null check (length(title) <= 120),
  body text check (length(body) <= 300),
  link text check (link like '/%' and link not like '//%'),
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_unread on public.notifications (user_id, created_at desc) where read_at is null;

create table public.deletion_requests (
  user_id uuid primary key references public.profiles(user_id) on delete restrict,
  requested_at timestamptz not null default now(),
  execute_after timestamptz not null default now() + interval '7 days'
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null,              -- no foreign key: survives nothing, but never blocks a purge
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_events_user on public.audit_events (user_id, created_at desc);

create table app.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (key, window_start)
);

-- ============================================================ 8. integrity triggers
create function app.is_purging() returns boolean language sql stable set search_path = '' as
$$ select coalesce(current_setting('app.purging', true), '') = 'on' $$;

-- Append-only tables.
create function app.block_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and app.is_purging() then return old; end if;
  raise exception '% on % is not allowed: the ledger is append-only', tg_op, tg_table_name using errcode = '42501';
end $$;
create trigger postings_immutable before update or delete on public.postings for each row execute function app.block_change();
create trigger allocations_immutable before update or delete on public.goal_allocations for each row execute function app.block_change();
create trigger audit_immutable before update or delete on public.audit_events for each row execute function app.block_change();
create trigger transactions_no_delete before delete on public.transactions for each row execute function app.block_change();
create trigger postings_no_truncate before truncate on public.postings for each statement execute function app.block_change();
create trigger transactions_no_truncate before truncate on public.transactions for each statement execute function app.block_change();
create trigger audit_no_truncate before truncate on public.audit_events for each statement execute function app.block_change();

-- Only descriptive fields of a transaction may change.
create function app.transactions_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if (to_jsonb(new) - array['payee','note']) is distinct from (to_jsonb(old) - array['payee','note']) then
    raise exception 'Only payee and note can change. Use a correction.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger transactions_guard before update on public.transactions for each row execute function app.transactions_guard();

-- A posting may only be added in the database transaction that created its parent, and must match its account.
create function app.postings_guard() returns trigger language plpgsql set search_path = '' as $$
declare t record; a record;
begin
  select created_xid, occurred_on into t from public.transactions where id = new.transaction_id;
  if t.created_xid is distinct from pg_current_xact_id() then
    raise exception 'Transaction is sealed' using errcode = '42501';
  end if;
  if new.occurred_on <> t.occurred_on then raise exception 'Posting date differs from its transaction'; end if;
  if new.account_id is not null then
    select currency, archived_at into a from public.accounts where id = new.account_id;
    if a.currency <> new.currency then raise exception 'Posting currency differs from its account'; end if;
    if a.archived_at is not null then raise exception 'Account is archived' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
create trigger postings_guard before insert on public.postings for each row execute function app.postings_guard();

-- Checked at commit: every transaction has at least two postings and balances.
create function app.check_balanced() returns trigger language plpgsql set search_path = '' as $$
declare v_id uuid; v_n int; v_base numeric; v_cur int; v_amt numeric;
begin
  v_id := case when tg_table_name = 'postings' then (to_jsonb(new)->>'transaction_id')::uuid else (to_jsonb(new)->>'id')::uuid end;
  select count(*), coalesce(sum(base_minor),0), count(distinct currency), coalesce(sum(amount_minor),0)
    into v_n, v_base, v_cur, v_amt from public.postings where transaction_id = v_id;
  if v_n < 2 or v_base <> 0 or (v_cur = 1 and v_amt <> 0) then
    raise exception 'Transaction % does not balance', v_id using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger transactions_balanced after insert on public.transactions
  deferrable initially deferred for each row execute function app.check_balanced();
create constraint trigger postings_balanced after insert on public.postings
  deferrable initially deferred for each row execute function app.check_balanced();

-- Categories: two levels, same kind as the parent, kind never changes.
create function app.categories_guard() returns trigger language plpgsql set search_path = '' as $$
declare p record;
begin
  if tg_op = 'UPDATE' and new.kind <> old.kind then raise exception 'A category cannot change kind'; end if;
  if new.parent_id is not null then
    select kind, parent_id into p from public.categories where id = new.parent_id;
    if p.parent_id is not null then raise exception 'Categories have two levels only'; end if;
    if p.kind <> new.kind then raise exception 'Subcategory kind must match its parent'; end if;
    if exists (select 1 from public.categories where parent_id = new.id) then
      raise exception 'A category with subcategories cannot become one'; end if;
  end if;
  return new;
end $$;
create trigger categories_guard before insert or update on public.categories for each row execute function app.categories_guard();

-- Budgets: expense categories only, and never both a parent and its child in one month (double counting).
create function app.budget_lines_guard() returns trigger language plpgsql set search_path = '' as $$
declare c record;
begin
  select id, kind, parent_id into c from public.categories where id = new.category_id;
  if c.kind <> 'expense' then raise exception 'Only expense categories can be budgeted'; end if;
  if exists (select 1 from public.budget_lines l join public.categories x on x.id = l.category_id
             where l.budget_id = new.budget_id and l.id <> new.id
               and (x.id = c.parent_id or x.parent_id = c.id)) then
    raise exception 'Budget either a category or its subcategories, not both'; end if;
  return new;
end $$;
create trigger budget_lines_guard before insert or update on public.budget_lines for each row execute function app.budget_lines_guard();

-- ============================================================ 9. authorisation helpers
-- A user who has enrolled a second factor must have used it in this session.
create function app.mfa_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;

create function app.require_user() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or not app.mfa_ok() then raise exception 'Not signed in' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where user_id = u) then
    raise exception 'No profile' using errcode = '42501'; end if;
  return u;
end $$;

create function app.audit(p_user uuid, p_action text, p_entity text, p_id text, p_details jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (user_id, action, entity, entity_id, details)
  values (p_user, p_action, p_entity, p_id, p_details) $$;

-- Configuration tables are audited by trigger; the ledger is audited by its own functions.
create function app.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  if app.is_purging() then return null; end if;
  perform app.audit((r->>'user_id')::uuid, lower(tg_op), tg_table_name, coalesce(r->>'id', r->>'account_id', r->>'user_id'));
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','accounts','categories','goals','debts','budget_lines','recurring_rules','deletion_requests'] loop
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function app.audit_row()', t);
  end loop;
end $$;

-- Counts a hit for one user and action; false once the limit for the window is passed.
create function app.within_limit(p_user uuid, p_action text, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01'); v int;
begin
  insert into app.rate_limits as r (key, window_start) values (p_user::text || ':' || p_action, v_start)
    on conflict (key, window_start) do update set hits = r.hits + 1 returning hits into v;
  return v <= p_max;
end $$;

-- ============================================================ 10. ledger write path
create function app.to_base(p_user uuid, p_amount bigint, p_currency char(3), p_rate numeric)
returns bigint language plpgsql stable set search_path = '' as $$
declare b record; e smallint;
begin
  select c.code, c.exponent into b from public.profiles p join public.currencies c on c.code = p.base_currency where p.user_id = p_user;
  if b.code = p_currency then return p_amount; end if;
  if p_rate is null or p_rate <= 0 then raise exception 'An exchange rate is required' using errcode = '22023'; end if;
  select exponent into e from public.currencies where code = p_currency;
  return round(p_amount * p_rate * power(10::numeric, b.exponent - e));
end $$;

create function app.money(p jsonb, p_key text, p_required boolean default true) returns bigint
language plpgsql immutable set search_path = '' as $$
declare v text := p->>p_key;
begin
  if v is null then
    if p_required then raise exception '% is required', p_key using errcode = '22023'; end if;
    return 0;
  end if;
  if v !~ '^[0-9]{1,14}$' or v::bigint < 1 or v::bigint > 10000000000000 then
    raise exception '% must be a positive whole number of minor units', p_key using errcode = '22023'; end if;
  return v::bigint;
end $$;

-- Builds and stores one transaction from a payload. Money arrives as text in minor units.
-- The caller never supplies postings: they are derived here from the kind.
create function app.record(p_user uuid, p jsonb, p_corrects uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := p->>'kind';
  v_ref uuid := (p->>'client_ref')::uuid;
  v_hash text := md5((p || jsonb_build_object('corrects', p_corrects))::text);
  v_date date := (p->>'occurred_on')::date;
  v_rate numeric := (p->>'rate')::numeric;
  v_amount bigint; v_to_amount bigint; v_fee bigint; v_base bigint; v_fee_base bigint; v_goal uuid := (p->>'goal_id')::uuid;
  v_old record; a record; b record; o record; g record; v_base_cur char(3); v_tz text;
  v_id uuid; v_sign int; v_lines_total bigint := 0; v_left bigint; v_line jsonb; v_n int; v_i int := 0; v_lb bigint; v_la bigint;
  v_cat_kind text; v_due bigint; v_extra bigint := 0; v_extra_base bigint := 0;
begin
  if v_ref is null or v_date is null then raise exception 'client_ref and occurred_on are required' using errcode = '22023'; end if;
  -- One writer per user: makes idempotency, refund caps and debt caps race-free.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));

  select id, request_hash into v_old from public.transactions where user_id = p_user and client_ref = v_ref;
  if found then
    if v_old.request_hash <> v_hash then raise exception 'client_ref was already used for a different request' using errcode = '23505'; end if;
    return v_old.id;
  end if;

  select base_currency, timezone into v_base_cur, v_tz from public.profiles where user_id = p_user;
  if v_date > (now() at time zone v_tz)::date then
    raise exception 'Future dates belong in recurring items' using errcode = '22023'; end if;
  if v_goal is not null and v_kind not in ('savings_contribution','savings_withdrawal') then
    raise exception 'goal_id does not apply to %', v_kind using errcode = '22023'; end if;

  select * into a from public.accounts where id = (p->>'account_id')::uuid and user_id = p_user;
  if not found then raise exception 'Account not found' using errcode = 'P0002'; end if;
  v_amount := app.money(p, 'amount_minor');

  if v_kind = 'refund' then
    select * into o from public.transactions where id = (p->>'refund_of')::uuid and user_id = p_user and kind = 'expense';
    if not found or exists (select 1 from public.transactions where reverses_id = o.id) then
      raise exception 'Only a live expense can be refunded' using errcode = '22023'; end if;
    if v_date < o.occurred_on then raise exception 'A refund cannot come before its expense' using errcode = '22023'; end if;
    if exists (select 1 from public.postings where transaction_id = o.id and account_id is not null and currency <> a.currency) then
      raise exception 'Refund in the currency of the expense' using errcode = '22023'; end if;
  end if;

  insert into public.transactions (user_id, kind, occurred_on, payee, note, external_ref, source, client_ref, request_hash,
                                   goal_id, refund_of, corrects_id, reason)
  values (p_user, v_kind, v_date, nullif(trim(p->>'payee'), ''), nullif(trim(p->>'note'), ''), nullif(trim(p->>'external_ref'), ''),
          coalesce(p->>'source', 'manual'), v_ref, v_hash, v_goal, (p->>'refund_of')::uuid, p_corrects, p->>'reason')
  returning id into v_id;

  if v_kind in ('opening_balance','adjustment') then
    -- direction: 'increase' or 'decrease' of the signed account balance (a debt is a negative balance)
    v_sign := case p->>'direction' when 'increase' then 1 when 'decrease' then -1 end;
    if v_sign is null then raise exception 'direction is required' using errcode = '22023'; end if;
    if v_kind = 'opening_balance' and exists (
      select 1 from public.postings x join public.transactions t on t.id = x.transaction_id
      where x.account_id = a.id and t.kind = 'opening_balance'
        and not exists (select 1 from public.transactions r where r.reverses_id = t.id)) then
      raise exception 'Account already has an opening balance' using errcode = '23505'; end if;
    v_base := app.to_base(p_user, v_amount, a.currency, v_rate);
    insert into public.postings (user_id, transaction_id, occurred_on, account_id, system_code, amount_minor, currency, base_minor) values
      (p_user, v_id, v_date, a.id, null, v_sign * v_amount, a.currency, v_sign * v_base),
      (p_user, v_id, v_date, null, case v_kind when 'adjustment' then 'adjustment' else 'opening' end, -v_sign * v_amount, a.currency, -v_sign * v_base);

  elsif v_kind in ('income','expense','refund') then
    if v_kind = 'income' and a.class = 'liability' then
      raise exception 'Income goes into an asset account' using errcode = '22023'; end if;
    v_sign := case v_kind when 'expense' then 1 else -1 end;        -- sign on the category side
    v_cat_kind := case v_kind when 'income' then 'income' else 'expense' end;
    v_base := app.to_base(p_user, v_amount, a.currency, v_rate);
    v_n := coalesce(jsonb_array_length(p->'lines'), 0);
    if v_n not between 1 and 20 then raise exception 'Give 1 to 20 category lines' using errcode = '22023'; end if;
    insert into public.postings (user_id, transaction_id, occurred_on, account_id, amount_minor, currency, base_minor)
      values (p_user, v_id, v_date, a.id, -v_sign * v_amount, a.currency, -v_sign * v_base);
    v_left := v_base;
    for v_line in select * from jsonb_array_elements(p->'lines') loop
      v_i := v_i + 1;
      v_la := app.money(v_line, 'amount_minor');
      v_lines_total := v_lines_total + v_la;
      if not exists (select 1 from public.categories where id = (v_line->>'category_id')::uuid and user_id = p_user
                     and kind = v_cat_kind and (archived_at is null or v_kind = 'refund')) then
        raise exception 'Category not found or of the wrong kind' using errcode = '22023'; end if;
      -- The last line takes the rounding remainder, so the base amounts always sum exactly.
      v_lb := case when v_i = v_n then v_left else round(v_base::numeric * v_la / v_amount) end;
      v_left := v_left - v_lb;
      insert into public.postings (user_id, transaction_id, occurred_on, category_id, amount_minor, currency, base_minor)
        values (p_user, v_id, v_date, (v_line->>'category_id')::uuid, v_sign * v_la, a.currency, v_sign * v_lb);
    end loop;
    if v_lines_total <> v_amount then raise exception 'Category lines must add up to the amount' using errcode = '22023'; end if;
    if v_kind = 'refund' then
      -- Per category: refunds that still stand can never exceed what the expense charged.
      if exists (
        select x.category_id from public.postings x join public.transactions t on t.id = x.transaction_id
        where x.category_id is not null and (t.id = o.id or t.refund_of = o.id)
          and not exists (select 1 from public.transactions r where r.reverses_id = t.id)
        group by x.category_id having sum(x.amount_minor) < 0) then
        raise exception 'Refund is more than the original expense' using errcode = '22023'; end if;
    end if;

  elsif v_kind in ('transfer','savings_contribution','savings_withdrawal','debt_disbursement','debt_repayment') then
    select * into b from public.accounts where id = (p->>'to_account_id')::uuid and user_id = p_user;
    if not found then raise exception 'Destination account not found' using errcode = 'P0002'; end if;
    if a.id = b.id then raise exception 'Choose two different accounts' using errcode = '22023'; end if;
    if v_kind = 'debt_disbursement' then
      if not (a.type = 'loan' or b.type = 'receivable') then raise exception 'A disbursement starts at a loan or ends at a receivable' using errcode = '22023'; end if;
    elsif v_kind = 'debt_repayment' then
      if not (b.type = 'loan' or a.type = 'receivable') then raise exception 'A repayment ends at a loan or starts at a receivable' using errcode = '22023'; end if;
    elsif a.type in ('loan','receivable') or b.type in ('loan','receivable') then
      raise exception 'Use a debt transaction for loans' using errcode = '22023';
    end if;

    if a.currency = b.currency then
      if p ? 'to_amount_minor' and app.money(p, 'to_amount_minor') <> v_amount then
        raise exception 'Same-currency amounts must match; record the difference as a fee' using errcode = '22023'; end if;
      v_to_amount := v_amount;
    else
      v_to_amount := app.money(p, 'to_amount_minor');
    end if;
    -- The base value moves unchanged from one side to the other, so a transfer never creates income or loss.
    v_base := case when a.currency = v_base_cur then v_amount
                   when b.currency = v_base_cur then v_to_amount
                   else app.to_base(p_user, v_amount, a.currency, v_rate) end;

    if v_kind = 'debt_repayment' then
      select abs(coalesce(sum(amount_minor), 0)) into v_due from public.postings
        where account_id = case when b.type = 'loan' then b.id else a.id end;
      if (case when b.type = 'loan' then v_to_amount else v_amount end) > v_due then
        raise exception 'Repayment is more than the outstanding balance' using errcode = '22023'; end if;
    end if;

    -- Fees and loan interest: an expense charged to the paying account inside the same transaction.
    v_fee := app.money(p, 'fee_minor', false);
    if v_fee > 0 then
      if not exists (select 1 from public.categories where id = (p->>'fee_category_id')::uuid and user_id = p_user and kind = 'expense') then
        raise exception 'fee_category_id must be an expense category' using errcode = '22023'; end if;
      v_fee_base := round(v_base::numeric * v_fee / v_amount);
      insert into public.postings (user_id, transaction_id, occurred_on, category_id, amount_minor, currency, base_minor)
        values (p_user, v_id, v_date, (p->>'fee_category_id')::uuid, v_fee, a.currency, v_fee_base);
      v_extra := v_fee; v_extra_base := v_fee_base;
    end if;
    insert into public.postings (user_id, transaction_id, occurred_on, account_id, amount_minor, currency, base_minor) values
      (p_user, v_id, v_date, a.id, -(v_amount + v_extra), a.currency, -(v_base + v_extra_base)),
      (p_user, v_id, v_date, b.id, v_to_amount, b.currency, v_base);

    if v_kind in ('savings_contribution','savings_withdrawal') then
      select * into g from public.goals where id = v_goal and user_id = p_user;
      if not found then raise exception 'Goal not found' using errcode = 'P0002'; end if;
      if g.currency <> (case when v_kind = 'savings_contribution' then b.currency else a.currency end) then
        raise exception 'Goal and account currencies differ' using errcode = '22023'; end if;
      insert into public.goal_allocations (user_id, goal_id, account_id, transaction_id, amount_minor, client_ref)
        values (p_user, v_goal, case when v_kind = 'savings_contribution' then b.id else a.id end, v_id,
                case when v_kind = 'savings_contribution' then v_to_amount else -v_amount end, v_ref);
      if (select sum(amount_minor) from public.goal_allocations where goal_id = v_goal) < 0 then
        raise exception 'The goal does not hold that much' using errcode = '22023'; end if;
    end if;
  else
    raise exception 'Unknown kind %', v_kind using errcode = '22023';
  end if;

  perform app.audit(p_user, 'record', 'transaction', v_id::text, jsonb_build_object('kind', v_kind));
  return v_id;
end $$;

create function app.reverse(p_user uuid, p_id uuid, p_reason text, p_ref uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o record; v_id uuid; v_old record; v_hash text := md5('reverse' || p_id::text);
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select id, request_hash into v_old from public.transactions where user_id = p_user and client_ref = p_ref;
  if found then
    if v_old.request_hash <> v_hash then raise exception 'client_ref was already used for a different request' using errcode = '23505'; end if;
    return v_old.id;
  end if;
  select * into o from public.transactions where id = p_id and user_id = p_user;
  if not found then raise exception 'Transaction not found' using errcode = 'P0002'; end if;
  if o.kind = 'reversal' or exists (select 1 from public.transactions where reverses_id = p_id) then
    raise exception 'Already reversed' using errcode = '22023'; end if;
  if exists (select 1 from public.transactions t where t.refund_of = p_id
             and not exists (select 1 from public.transactions r where r.reverses_id = t.id)) then
    raise exception 'Reverse its refunds first' using errcode = '22023'; end if;

  -- Same accounting date as the original, so past periods are restated; recorded_at shows when.
  insert into public.transactions (user_id, kind, occurred_on, client_ref, request_hash, reverses_id, goal_id, reason)
    values (p_user, 'reversal', o.occurred_on, p_ref, v_hash, p_id, o.goal_id, p_reason) returning id into v_id;
  insert into public.postings (user_id, transaction_id, occurred_on, account_id, category_id, system_code, amount_minor, currency, base_minor)
    select user_id, v_id, occurred_on, account_id, category_id, system_code, -amount_minor, currency, -base_minor
    from public.postings where transaction_id = p_id;
  insert into public.goal_allocations (user_id, goal_id, account_id, transaction_id, amount_minor, client_ref)
    select user_id, goal_id, account_id, v_id, -amount_minor, p_ref from public.goal_allocations where transaction_id = p_id;
  update public.recurring_occurrences set status = 'due', transaction_id = null where transaction_id = p_id;
  perform app.audit(p_user, 'reverse', 'transaction', p_id::text, jsonb_build_object('reversal', v_id, 'reason', p_reason));
  return v_id;
end $$;

-- Checked after a reversal or a whole correction, never between its two halves.
create function app.assert_state(p_user uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.goal_allocations where user_id = p_user group by goal_id having sum(amount_minor) < 0) then
    raise exception 'That money has already left the goal' using errcode = '22023'; end if;
  if exists (select 1 from public.accounts a join public.postings x on x.account_id = a.id
             where a.user_id = p_user and a.type in ('loan','receivable') group by a.id, a.type
             having (a.type = 'loan' and sum(x.amount_minor) > 0) or (a.type = 'receivable' and sum(x.amount_minor) < 0)) then
    raise exception 'This would leave a debt repaid beyond what was borrowed' using errcode = '22023'; end if;
end $$;

-- ============================================================ 11. public API (RPC)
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

-- ============================================================ 12. reads (run as the caller, so RLS applies)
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

-- ============================================================ 13. server-only functions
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

-- ============================================================ 14. row level security and grants
do $$ declare t text; begin
  foreach t in array array['profiles','accounts','categories','goals','transactions','postings','goal_allocations','exchange_rates',
    'debts','budgets','budget_lines','recurring_rules','recurring_occurrences','attachments','notifications','deletion_requests','audit_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy own_read on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy second_factor on public.%I as restrictive for all to authenticated using ((select app.mfa_ok())) with check ((select app.mfa_ok()))', t);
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
grant execute on function app.mfa_ok(), app.is_purging() to authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.record_transaction(jsonb), public.reverse_transaction(uuid, text, uuid), public.correct_transaction(uuid, jsonb, text, uuid),
  public.create_account(jsonb), public.archive_account(uuid), public.allocate_to_goal(uuid, uuid, bigint, uuid),
  public.settle_occurrence(uuid, jsonb), public.skip_occurrence(uuid), public.set_base_currency(char),
  public.check_rate_limit(text), public.log_security_event(text),
  public.period_summary(date, date), public.spending_by_category(date, date), public.net_worth(date) to authenticated;
grant execute on function public.purge_user(uuid) to service_role;

-- ============================================================ 15. seed (extend during phase 1)
insert into public.currencies values
  ('GHS','Ghanaian cedi','GH₵',2),('USD','US dollar','$',2),('EUR','Euro','€',2),('GBP','Pound sterling','£',2),
  ('NGN','Nigerian naira','₦',2),('XOF','West African CFA franc','CFA',0);
insert into public.institutions (code, name, country, kind) values
  ('mtn_momo','MTN MoMo','GH','mobile_money'),('telecel_cash','Telecel Cash','GH','mobile_money'),('at_money','AT Money','GH','mobile_money'),
  ('gcb','GCB Bank','GH','bank'),('ecobank_gh','Ecobank Ghana','GH','bank'),('absa_gh','Absa Bank Ghana','GH','bank'),
  ('stanbic_gh','Stanbic Bank Ghana','GH','bank'),('fidelity_gh','Fidelity Bank Ghana','GH','bank'),('calbank','CalBank','GH','bank');
insert into public.category_templates (code, parent_code, kind, name, icon, sort_order) values
  ('salary',null,'income','Salary','briefcase',1),('business',null,'income','Business','store',2),
  ('gifts_in',null,'income','Gifts and support','gift',3),('interest_in',null,'income','Interest','percent',4),('other_in',null,'income','Other income','circle',9),
  ('food',null,'expense','Food','utensils',1),('groceries','food','expense','Groceries','shopping-basket',1),('eating_out','food','expense','Eating out','utensils',2),
  ('transport',null,'expense','Transport','bus',2),('trotro','transport','expense','Trotro and taxi','bus',1),('fuel','transport','expense','Fuel','fuel',2),
  ('housing',null,'expense','Housing','house',3),('rent','housing','expense','Rent','house',1),('electricity','housing','expense','Electricity','zap',2),('water','housing','expense','Water','droplet',3),
  ('airtime',null,'expense','Airtime and data','smartphone',4),('health',null,'expense','Health','heart-pulse',5),('education',null,'expense','Education','book-open',6),
  ('family',null,'expense','Family support','users',7),('giving',null,'expense','Church and giving','hand-heart',8),
  ('fees',null,'expense','Fees and charges','receipt',9),('debt_interest','fees','expense','Loan interest','percent',1),('other_out',null,'expense','Other','circle',99);
