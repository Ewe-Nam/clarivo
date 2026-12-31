import { afterAll, beforeEach, expect, test } from "vitest";
import { asOwner, Person, pool, uuid } from "./person";

afterAll(() => pool.end());

let ama: Person, cash: string;
beforeEach(async () => {
  ama = await Person.signUp();
  cash = await ama.account({ name: "Cash", type: "cash" }, { amount_minor: "100000" });
});

/**
 * Saves without the write limit. The limit also queues one person's saves, which would hide a missing lock,
 * and it stops queueing them each time a new minute starts.
 */
const save = async (entry: object) =>
  (await asOwner<{ id: string }>("select app.record($1, $2) id", [ama.id, { client_ref: uuid(), occurred_on: "2026-06-10", ...entry }]))[0]!.id;

/** Opens every connection first, so that calls start together and not as each connection becomes ready. */
beforeEach(async () => {
  await Promise.all(Array.from({ length: 12 }, () => pool.query("select pg_sleep(0.05)")));
});

/** Starts all the calls at once, each on its own connection, and counts the ones that worked. */
const race = async <T>(calls: (() => Promise<T>)[]) => {
  const results = await Promise.allSettled(calls.map((call) => call()));
  return {
    worked: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
    errors: results.flatMap((r) => (r.status === "rejected" ? [String(r.reason.message)] : [])),
  };
};
const times = <T>(n: number, call: () => Promise<T>) => race(Array.from({ length: n }, () => call));

test("the calls really do overlap", async () => {
  const started = Date.now();
  await Promise.all(Array.from({ length: 8 }, () => pool.query("select pg_sleep(0.3)")));
  expect(Date.now() - started).toBeLessThan(1500);
});

// Races depend on timing. This does not: it holds one person's lock and shows that each write waits for it.
test("every function that writes to the ledger waits its turn", async () => {
  const entry = await ama.spend(cash, 100);
  const [first, second] = [await ama.record(entry), await ama.record(entry)];
  const spare = await ama.account({ name: "Spare", type: "cash" });
  const goal = await ama.one<string>("insert into goals (user_id, name, target_minor, currency) values ($1, 'Trip', 100, 'GHS') returning id", [ama.id]);
  const rule = await ama.one(`insert into recurring_rules (user_id, name, kind, account_id, category_id, amount_minor, frequency, anchor_on)
    values ($1, 'Rent', 'expense', $2, $3, 100, 'monthly', '2026-06-01') returning id`, [ama.id, cash, entry.lines[0]!.category_id]);
  const [bill] = await asOwner("insert into recurring_occurrences (user_id, rule_id, due_on) values ($1, $2, '2026-06-01') returning id", [ama.id, rule]);

  const writes: Record<string, () => Promise<unknown>> = {
    record: () => save(entry),
    reverse: () => ama.reverse(first),
    correct: () => ama.correct(second, entry),
    create: () => ama.account({ name: "New", type: "cash" }),
    archive: () => ama.query("select archive_account($1)", [spare]),
    allocate: () => ama.query("select allocate_to_goal($1, $2, 1, $3)", [goal, cash, uuid()]),
    settle: () => ama.query("select settle_occurrence($1, $2)", [bill!.id, { ...entry, client_ref: uuid(), occurred_on: "2026-06-01" }]),
    currency: () => ama.query("select set_base_currency('GHS')").catch((e: Error) => expect(e.message).toMatch(/fixed/)),
  };
  const holder = await pool.connect();
  const finished: string[] = [];
  try {
    await holder.query("begin");
    await holder.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [ama.id]);
    const waiting = Object.entries(writes).map(([name, write]) => write().then(() => finished.push(name)));
    await expect.poll(async () => (await asOwner(`select count(*)::int n from pg_locks where locktype = 'advisory' and not granted`))[0]!.n, { timeout: 5000 })
      .toBeGreaterThanOrEqual(waiting.length);
    expect(finished).toEqual([]);
    await holder.query("commit");
    await Promise.all(waiting);
  } finally {
    holder.release();
  }
  expect(finished).toHaveLength(Object.keys(writes).length);
});

test("eight copies of one save record one transaction", async () => {
  const entry = { ...(await ama.spend(cash, 500)), client_ref: uuid() };
  const { worked, errors } = await times(8, () => save(entry));
  expect(errors).toEqual([]);
  expect(new Set(worked).size).toBe(1);
  expect(await ama.balance(cash)).toBe(99500);
});

test("different saves at the same moment are all kept", async () => {
  const entry = await ama.spend(cash, 100);
  const { worked } = await times(10, () => ama.record(entry));
  expect(new Set(worked).size).toBe(10);
  expect(await ama.balance(cash)).toBe(99000);
});

test("two repayments cannot together exceed the loan", async () => {
  const loan = await ama.account({ name: "Loan", type: "loan", counterparty: "Kofi" });
  await ama.record({ kind: "debt_disbursement", account_id: loan, to_account_id: cash, amount_minor: "10000" });
  const { worked, errors } = await times(8, () => save({ kind: "debt_repayment", account_id: cash, to_account_id: loan, amount_minor: "6000" }));
  expect(worked).toHaveLength(1);
  expect(errors.every((e) => /outstanding/.test(e))).toBe(true);
  expect(await ama.balance(loan)).toBe(-4000);
});

test("two refunds cannot together exceed the expense", async () => {
  const entry = await ama.spend(cash, 10000);
  const bought = await ama.record(entry);
  const { worked, errors } = await times(8, () => save({ ...entry, kind: "refund", refund_of: bought, amount_minor: "6000", lines: [{ ...entry.lines[0], amount_minor: "6000" }] }));
  expect(worked).toHaveLength(1);
  expect(errors.every((e) => /more than the original/.test(e))).toBe(true);
});

test("one entry is reversed once, however many ask", async () => {
  const id = await ama.record(await ama.spend(cash, 5000));
  const { worked, errors } = await times(6, () => ama.reverse(id));
  expect(worked).toHaveLength(1);
  expect(errors.every((e) => /Already reversed/.test(e))).toBe(true);
  expect(await ama.balance(cash)).toBe(100000);
});

test("the same money cannot be earmarked twice", async () => {
  const goals = await ama.query<{ id: string }>(`insert into goals (user_id, name, target_minor, currency)
    select $1, 'Goal ' || n, 100000, 'GHS' from generate_series(1, 8) n returning id`, [ama.id]);
  const { worked, errors } = await race(goals.map((g) => () => ama.query("select allocate_to_goal($1, $2, 70000, $3)", [g.id, cash, uuid()])));
  expect(worked).toHaveLength(1);
  expect(errors.every((e) => /unallocated/.test(e))).toBe(true);
});

test("an account cannot be archived while money is arriving in it", async () => {
  for (let round = 0; round < 10; round++) {
    const spare = await ama.account({ name: `Spare ${round}`, type: "cash" });
    await race([
      () => save({ kind: "transfer", account_id: cash, to_account_id: spare, amount_minor: "100" }),
      () => ama.query("select archive_account($1)", [spare]).then(() => "archived"),
    ]);
    const archived = (await ama.one("select archived_at from accounts where id = $1", [spare])) !== null;
    expect(await ama.balance(spare)).toBe(archived ? 0 : 100);
  }
});

test("the write limit holds when entries arrive together", async () => {
  const entry = await ama.spend(cash, 1);
  const { errors } = await times(130, () => ama.record(entry));
  // The minute may turn during the test, which starts a new allowance.
  expect(errors.every((e) => /Too many/.test(e))).toBe(true);
  expect(errors.length === 10 || new Date().getSeconds() < 15).toBe(true);
});
