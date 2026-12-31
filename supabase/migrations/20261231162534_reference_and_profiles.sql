-- See docs/blueprint/05-database.md and 08-accounting-rules.md.
-- Money is bigint in minor units. Postings are signed (debit > 0) and every transaction sums to zero.
-- Child rows use composite foreign keys (id, user_id), so a row can never point at another user's row.

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;


-- reference data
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

-- people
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
