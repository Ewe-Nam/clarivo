-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- debts, budgets, bills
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

-- attachments, notifications, privacy, audit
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
