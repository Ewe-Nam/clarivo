import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { asOwner, asRole, Person, pool, uuid } from "./person";

afterAll(() => pool.end());

let ama: Person, kojo: Person;
let amaCash: string, kojoCash: string, spent: string;
beforeAll(async () => {
  ama = await Person.signUp();
  kojo = await Person.signUp();
  amaCash = await ama.account({ name: "Cash", type: "cash" }, { amount_minor: "50000" });
  kojoCash = await kojo.account({ name: "Cash", type: "cash" }, { amount_minor: "1000" });
  spent = await ama.record(await ama.spend(amaCash, 500));
  await ama.query("insert into goals (user_id, name, target_minor, currency) values ($1, 'Trip', 100, 'GHS')", [ama.id]);
});

// These read the catalogue, so a new table or function is covered without anyone remembering to add it.
describe("every object in the database", () => {
  test("each public table has row level security and a policy", async () => {
    expect(await asOwner(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
      and (not c.relrowsecurity or not exists (select 1 from pg_policy p where p.polrelid = c.oid))`)).toEqual([]);
  });
  test("each table holding a user_id requires an open session", async () => {
    expect(await asOwner(`select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'open_session' and not p.polpermissive)`)).toEqual([]);
  });
  test("each view runs with the caller's rights", async () => {
    expect(await asOwner(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v','m')
      and not coalesce(reloptions, '{}') @> array['security_invoker=true']`)).toEqual([]);
  });
  test("visitors who are not signed in can use nothing", async () => {
    expect(await asOwner(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v','m','p')
      and has_table_privilege('anon', oid, 'select, insert, update, delete, truncate')`)).toEqual([]);
    expect(await asOwner(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace)
      and has_function_privilege('anon', p.oid, 'execute')`)).toEqual([]);
  });
  test("signed-in users can run only the approved functions", async () => {
    const allowed = await asOwner<{ f: string }>(`select p.pronamespace::regnamespace || '.' || p.proname f from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace) and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    expect(allowed.map((r) => r.f)).toEqual([
      "app.is_purging", "app.session_ok", "public.allocate_to_goal", "public.archive_account", "public.check_rate_limit",
      "public.correct_transaction", "public.create_account", "public.log_security_event", "public.net_worth", "public.period_summary",
      "public.record_transaction", "public.reverse_transaction", "public.set_base_currency", "public.settle_occurrence",
      "public.skip_occurrence", "public.spending_by_category",
    ]);
  });
  test("the ledger can be read but not written directly", async () => {
    const tables = ["transactions", "postings", "goal_allocations", "audit_events", "accounts", "debts"];
    expect(await asOwner(`select t from unnest($1::text[]) t where has_table_privilege('authenticated', 'public.' || t, 'insert, delete, truncate')`, [tables])).toEqual([]);
    expect(await asOwner(`select 1 where has_any_column_privilege('authenticated', 'public.postings', 'update')`)).toEqual([]);
  });
  test("privileged functions pin their search path", async () => {
    expect(await asOwner(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace)
      and p.prosecdef and not coalesce(p.proconfig, '{}') @> array['search_path=""']`)).toEqual([]);
  });
  test("a function added later starts closed", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin; create function public.added_later() returns int language sql as 'select 1'");
      const { rows } = await client.query("select has_function_privilege('anon', 'public.added_later()', 'execute') a, has_function_privilege('authenticated', 'public.added_later()', 'execute') b");
      expect(rows).toEqual([{ a: false, b: false }]);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("one person and another", () => {
  test("no table or view shows another person's rows", async () => {
    const holders = await asOwner<{ name: string }>(`select c.relname name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v')`);
    expect(holders.length).toBeGreaterThan(17);
    for (const { name } of holders) {
      expect(await kojo.query(`select 1 from "${name}" where user_id <> $1`, [kojo.id]), name).toEqual([]);
    }
    expect((await ama.query("select 1 from transactions")).length).toBeGreaterThan(0);
  });
  test("another person's ids are refused by every function that takes one", async () => {
    const mine = await kojo.spend(kojoCash, 1);
    await kojo.refuses({ ...mine, account_id: amaCash }, /Account not found/);
    await kojo.refuses({ ...mine, lines: [{ category_id: await ama.category("groceries"), amount_minor: "1" }] }, /Category/);
    await kojo.refuses({ kind: "transfer", account_id: kojoCash, to_account_id: amaCash, amount_minor: "1" }, /Destination/);
    await kojo.refuses({ ...mine, kind: "refund", refund_of: spent }, /live expense/);
    await expect(kojo.reverse(spent)).rejects.toThrow(/not found/);
    await expect(kojo.correct(spent, mine)).rejects.toThrow(/not found/);
    const goal = await ama.one("select id from goals");
    await kojo.refused("select allocate_to_goal($1, $2, 1, $3)", [goal, kojoCash, uuid()], /Goal not found/);
    await kojo.refused("select settle_occurrence($1, $2)", [uuid(), mine], /Bill not found/);
    await kojo.query("select archive_account($1)", [amaCash]);
    expect(await ama.one("select archived_at from accounts where id = $1", [amaCash])).toBeNull();
  });
  test("rows cannot be written for, or linked to, another person", async () => {
    await kojo.refused("insert into goals (user_id, name, target_minor, currency) values ($1, 'x', 1, 'GHS')", [ama.id], /row-level security/);
    await kojo.refused(`insert into recurring_rules (user_id, name, kind, account_id, category_id, amount_minor, frequency, anchor_on)
      values ($1, 'x', 'expense', $2, $3, 1, 'monthly', '2026-06-01')`, [kojo.id, amaCash, await kojo.category("groceries")], /foreign key/);
    expect(await kojo.query("update transactions set note = 'x' where id = $1 returning id", [spent])).toEqual([]);
  });
});

describe("tampering", () => {
  test("a signed-in user cannot rewrite history", async () => {
    await ama.refused("update postings set amount_minor = 1", [], /permission denied/);
    await ama.refused("delete from transactions", [], /permission denied/);
    await ama.refused("update transactions set occurred_on = '2026-01-01'", [], /permission denied/);
    await ama.refused("select app.record($1, $2)", [ama.id, {}], /permission denied/);
    await ama.refused("select purge_user($1)", [ama.id], /permission denied/);
    await ama.refused("insert into deletion_requests (user_id, execute_after) values ($1, now())", [ama.id], /permission denied/);
    await ama.query("update transactions set note = 'lunch' where id = $1", [spent]);
  });
  test("not even the database owner can change or add to a saved transaction", async () => {
    await expect(asOwner("update postings set amount_minor = amount_minor + 1 where user_id = $1", [ama.id])).rejects.toThrow(/append-only/);
    await expect(asOwner(`insert into postings (user_id, transaction_id, occurred_on, account_id, amount_minor, currency, base_minor)
      values ($1, $2, '2026-06-10', $3, 1, 'GHS', 1)`, [ama.id, spent, amaCash])).rejects.toThrow(/sealed/);
    await expect(asOwner(`insert into transactions (user_id, kind, occurred_on, client_ref, request_hash) values ($1, 'income', '2026-06-10', $2, 'x')`,
      [ama.id, uuid()])).rejects.toThrow(/balance/);
  });
});

describe("sessions", () => {
  test("no session, no access", async () => {
    await expect(asRole("anon", {}, "select * from accounts")).rejects.toThrow(/permission denied/);
    await expect(asRole("anon", {}, "select record_transaction('{}')")).rejects.toThrow(/permission denied/);
    await expect(asRole("authenticated", {}, "select record_transaction('{}')")).rejects.toThrow(/Not signed in/);
  });
  test("signing out closes the data at once, though the token is still valid", async () => {
    const esi = await Person.signUp();
    const cash = await esi.account({ name: "Cash", type: "cash" }, { amount_minor: "1000" });
    const entry = await esi.spend(cash, 1);
    const [phone, laptop] = [esi.session, uuid()];
    await asOwner("insert into auth.sessions (id, user_id) values ($1, $2)", [laptop, esi.id]);
    await asOwner("delete from auth.sessions where id = $1", [phone]);
    for (const session of [phone, kojo.session, ""]) {
      esi.session = session;
      expect(await esi.query("select 1 from accounts")).toHaveLength(0);
      await esi.refuses(entry, /Not signed in/);
    }
    esi.session = laptop;
    expect(await esi.query("select 1 from accounts")).toHaveLength(1);
  });
  test("once a second factor is on, a password alone reads and writes nothing", async () => {
    const efua = await Person.signUp();
    const cash = await efua.account({ name: "Cash", type: "cash" }, { amount_minor: "1000" });
    const entry = await efua.spend(cash, 1);
    const enrol = (status: string) => asOwner(`insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
      values ($1, $2, 'totp', $3, now(), now())`, [uuid(), efua.id, status]);
    await enrol("unverified");
    expect(await efua.query("select 1 from accounts")).toHaveLength(1);
    await enrol("verified");
    expect(await efua.query("select 1 from accounts")).toHaveLength(0);
    expect(await efua.query("select 1 from profiles")).toHaveLength(0);
    await efua.refuses(entry, /Not signed in/);
    efua.aal = "aal2";
    expect(await efua.query("select 1 from accounts")).toHaveLength(1);
    await efua.record(entry);
  });
  test("limits and the security log", async () => {
    const tries: unknown[] = [];
    for (let i = 0; i < 6; i++) tries.push(await kojo.one("select check_rate_limit('export')"));
    expect(tries).toEqual([true, true, true, true, true, false]);
    expect(await kojo.one("select check_rate_limit('anything')")).toBe(false);
    await kojo.query("select log_security_event('sign_in')");
    await kojo.refused("select log_security_event('free text')", [], /Unknown/);
  });
});

describe("deleting an account", () => {
  test("waits, then removes everything of that person and nothing of anyone else", async () => {
    const yaw = await Person.signUp();
    const cash = await yaw.account({ name: "Cash", type: "cash" }, { amount_minor: "1000" });
    await yaw.record(await yaw.spend(cash, 10));
    const others = async () => (await asOwner("select count(*)::int n from postings where user_id = $1", [ama.id]))[0]!.n;
    const before = await others();
    const purge = () => asRole("service_role", {}, "select purge_user($1)", [yaw.id]);

    await yaw.query("insert into deletion_requests (user_id) values ($1)", [yaw.id]);
    await expect(purge()).rejects.toThrow(/No deletion/);
    await asOwner("update deletion_requests set execute_after = now() - interval '1 minute' where user_id = $1", [yaw.id]);
    await purge();

    const tables = await asOwner<{ name: string }>(`select c.relname name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`);
    for (const { name } of tables) expect(await asOwner(`select 1 from "${name}" where user_id = $1`, [yaw.id]), name).toEqual([]);
    expect(await others()).toBe(before);
  });
});
