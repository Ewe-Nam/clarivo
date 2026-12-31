-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- ledger write path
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
