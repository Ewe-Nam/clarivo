-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- integrity triggers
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
