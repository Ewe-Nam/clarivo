-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- authorisation helpers
-- True while the caller's session is still open and has passed every step it needs.
--   * A token stays valid for up to an hour after "sign out everywhere", so the session itself must still exist.
--   * A user who has enrolled a second factor must have used it in this session.
create function app.session_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s
                 where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid())
     and (coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'))
$$;

create function app.require_user() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or not app.session_ok() then raise exception 'Not signed in' using errcode = '42501'; end if;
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
