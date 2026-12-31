-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- accounts and categories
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

-- goals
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

-- ledger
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
