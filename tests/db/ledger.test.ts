import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { asOwner, Person, pool, uuid } from "./person";

afterAll(() => pool.end());

let ama: Person;
let momo: string, bank: string;
beforeAll(async () => {
  ama = await Person.signUp();
});

/** Every block starts with its own person: 1,000.00 in MoMo, nothing in the bank. */
const fresh = () =>
  beforeAll(async () => {
    ama = await Person.signUp();
    momo = await ama.account({ name: "MoMo", type: "mobile_money" }, { amount_minor: "100000" });
    bank = await ama.account({ name: "Bank", type: "bank_current" });
  });

describe("income, expenses and transfers", () => {
  fresh();

  test("signing up copies the default categories", async () => {
    expect(Number(await ama.one("select count(*) from categories"))).toBe(23);
  });
  test("an opening balance is not income", async () => {
    expect(await ama.summary()).toEqual({ income: 0, expense: 0, net: 0, rate: null });
  });
  test("income and a split expense", async () => {
    await ama.record({ kind: "income", account_id: bank, amount_minor: "420000", lines: [{ category_id: await ama.category("salary"), amount_minor: "420000" }] });
    await ama.record({ kind: "expense", account_id: bank, amount_minor: "30000", lines: [
      { category_id: await ama.category("groceries"), amount_minor: "20000" }, { category_id: await ama.category("fuel"), amount_minor: "10000" }] });
    expect(await ama.summary()).toEqual({ income: 420000, expense: 30000, net: 390000, rate: 9286 });
  });
  test("a transfer adds only its fee to expenses", async () => {
    await ama.record({ kind: "transfer", account_id: bank, to_account_id: momo, amount_minor: "50000", fee_minor: "500", fee_category_id: await ama.category("fees") });
    expect(await ama.summary()).toEqual({ income: 420000, expense: 30500, net: 389500, rate: 9274 });
    expect([await ama.balance(bank), await ama.balance(momo)]).toEqual([339500, 150000]);
  });
  test("an adjustment is outside expenses but changes net worth", async () => {
    const before = [(await ama.summary()).expense, (await ama.netWorth()).net] as const;
    await ama.record({ kind: "adjustment", account_id: momo, amount_minor: "1200", direction: "decrease" });
    expect([(await ama.summary()).expense, (await ama.netWorth()).net]).toEqual([before[0], before[1] - 1200]);
  });
  test("a card purchase and its later payment are one expense", async () => {
    const card = await ama.account({ name: "Card", type: "credit_card", credit_limit_minor: "500000" });
    const before = (await ama.summary()).expense;
    await ama.record(await ama.spend(card, 8000));
    await ama.record({ kind: "transfer", account_id: bank, to_account_id: card, amount_minor: "8000" });
    expect([(await ama.summary()).expense - before, await ama.balance(card)]).toEqual([8000, 0]);
  });
  test("repeating a request returns the same transaction; reusing its key for another is refused", async () => {
    const body = { ...(await ama.spend(bank, 100)), client_ref: uuid() };
    expect(await ama.record(body)).toBe(await ama.record(body));
    await ama.refuses({ ...body, note: "different" }, /already used/);
  });
  test("invalid entries are refused", async () => {
    const ok = await ama.spend(bank, 100);
    const lines = (code: string, amount: string) => ama.category(code).then((category_id) => [{ category_id, amount_minor: amount }]);
    await ama.refuses({ ...ok, amount_minor: "0" }, /positive/);
    await ama.refuses({ ...ok, amount_minor: "-5" }, /positive/);
    await ama.refuses({ ...ok, amount_minor: "1.5" }, /positive/);
    await ama.refuses({ ...ok, occurred_on: "2999-01-01" }, /Future/);
    await ama.refuses({ ...ok, lines: await lines("groceries", "99") }, /add up/);
    await ama.refuses({ ...ok, lines: await lines("salary", "100") }, /wrong kind/);
    await ama.refuses({ kind: "opening_balance", account_id: bank, amount_minor: "1", direction: "increase" }, /Not a user/);
  });
  test("an account with money in it cannot be archived", () => ama.refused("select archive_account($1)", [bank], /remaining balance/));
});

describe("corrections and refunds", () => {
  fresh();

  test("a correction restates the period and keeps the original", async () => {
    const wrong = await ama.record(await ama.spend(momo, 30000));
    await ama.correct(wrong, { ...(await ama.spend(momo, 25000)), occurred_on: "2026-06-11" });
    expect((await ama.summary()).expense).toBe(25000);
    expect(await ama.query("select id from transactions where id = $1", [wrong])).toHaveLength(1);
    expect(await ama.query("select id from live_transactions where id = $1", [wrong])).toHaveLength(0);
    await expect(ama.reverse(wrong)).rejects.toThrow(/Already/);
  });
  test("repeating a correction returns the same replacement", async () => {
    const id = await ama.record(await ama.spend(momo, 700));
    const refs = { replacement: uuid(), reversal: uuid() };
    const better = await ama.spend(momo, 700, "fuel");
    expect(await ama.correct(id, better, refs)).toBe(await ama.correct(id, better, refs));
  });
  test("a refund lowers expenses, is capped, and blocks reversing its expense", async () => {
    const before = await ama.summary();
    const groceries = await ama.category("groceries");
    const refund = (amount: string, of: string) => ({ kind: "refund", account_id: momo, amount_minor: amount, refund_of: of, lines: [{ category_id: groceries, amount_minor: amount }] });
    const bought = await ama.record(await ama.spend(momo, 20000));
    const back = await ama.record(refund("5000", bought));
    expect((await ama.summary()).expense - before.expense).toBe(15000);
    expect((await ama.summary()).income).toBe(before.income);
    await ama.refuses(refund("15001", bought), /more than the original/);
    await expect(ama.reverse(bought)).rejects.toThrow(/refunds first/);
    await ama.reverse(back);
    await ama.reverse(bought);
    expect(await ama.summary()).toEqual(before);
  });
});

describe("debts", () => {
  fresh();
  let loan: string, borrowed: string;

  test("borrowing is not income and leaves net worth unchanged", async () => {
    loan = await ama.account({ name: "Loan", type: "loan", counterparty: "Kofi" });
    borrowed = await ama.record({ kind: "debt_disbursement", account_id: loan, to_account_id: bank, amount_minor: "200000" });
    expect((await ama.summary()).income).toBe(0);
    expect(await ama.netWorth()).toEqual({ assets: 300000, owed: 200000, net: 100000, booked: false });
  });
  test("only the interest in a repayment is an expense", async () => {
    await ama.record({ kind: "debt_repayment", account_id: bank, to_account_id: loan, amount_minor: "50000", fee_minor: "2000", fee_category_id: await ama.category("debt_interest") });
    expect([await ama.balance(loan), (await ama.summary()).expense]).toEqual([-150000, 2000]);
  });
  test("a loan can never be repaid beyond what was borrowed", async () => {
    await ama.refuses({ kind: "debt_repayment", account_id: bank, to_account_id: loan, amount_minor: "150001" }, /outstanding/);
    await expect(ama.reverse(borrowed)).rejects.toThrow(/beyond what was borrowed/);
    await ama.correct(borrowed, { kind: "debt_disbursement", account_id: loan, to_account_id: bank, amount_minor: "200000" });
    expect(await ama.balance(loan)).toBe(-150000);
  });
  test("a plain transfer to a loan is refused", () =>
    ama.refuses({ kind: "transfer", account_id: bank, to_account_id: loan, amount_minor: "1" }, /debt transaction/));
  test("lending changes neither expenses nor net worth", async () => {
    const before = [(await ama.summary()).expense, (await ama.netWorth()).net];
    const friend = await ama.account({ name: "Esi", type: "receivable", counterparty: "Esi" });
    await ama.record({ kind: "debt_disbursement", account_id: bank, to_account_id: friend, amount_minor: "10000" });
    expect([(await ama.summary()).expense, (await ama.netWorth()).net]).toEqual(before);
  });
  test("interest added by the lender raises the debt and expenses", async () => {
    const before = [await ama.balance(loan), (await ama.summary()).expense] as const;
    await ama.record(await ama.spend(loan, 3000, "debt_interest"));
    expect([await ama.balance(loan), (await ama.summary()).expense]).toEqual([before[0] - 3000, before[1] + 3000]);
  });
});

describe("savings goals", () => {
  fresh();
  let goal: string, saver: string, saved: string;
  const held = () => ama.one("select allocated_minor from account_balances where account_id = $1", [saver]).then(Number);

  test("saving is not spending, and earmarks the money", async () => {
    saver = await ama.account({ name: "Savings", type: "bank_savings" });
    goal = await ama.one("insert into goals (user_id, name, target_minor, currency) values ($1, 'Laptop', 500000, 'GHS') returning id", [ama.id]);
    saved = await ama.record({ kind: "savings_contribution", account_id: momo, to_account_id: saver, amount_minor: "60000", goal_id: goal });
    expect([(await ama.summary()).expense, await held()]).toEqual([0, 60000]);
  });
  test("a contribution already spent cannot be reversed", async () => {
    const out = { kind: "savings_withdrawal", account_id: saver, to_account_id: momo, goal_id: goal };
    const taken = await ama.record({ ...out, amount_minor: "10000" });
    await expect(ama.reverse(saved)).rejects.toThrow(/already left/);
    await ama.reverse(taken);
    await ama.refuses({ ...out, amount_minor: "60001" }, /does not hold/);
  });
  test("money that is not there cannot be earmarked", () =>
    ama.refused("select allocate_to_goal($1, $2, $3, $4)", [goal, saver, 1, uuid()], /unallocated/));
  test("reversing a contribution releases the earmark", async () => {
    await ama.reverse(saved);
    expect(await held()).toBe(0);
  });
});

describe("currencies", () => {
  fresh();
  let usd: string;

  test("an exchange keeps its value in the main currency", async () => {
    usd = await ama.account({ name: "USD", type: "bank_current", currency: "USD" });
    const id = await ama.record({ kind: "transfer", account_id: momo, to_account_id: usd, amount_minor: "12345", to_amount_minor: "1000" });
    expect(await ama.balance(usd)).toBe(1000);
    expect(Number(await ama.one("select sum(base_minor) from postings where transaction_id = $1", [id]))).toBe(0);
  });
  test("a foreign expense needs a rate, and its split still adds up exactly", async () => {
    await ama.refuses(await ama.spend(usd, 100), /exchange rate/);
    const part = async (code: string, amount_minor: string) => ({ category_id: await ama.category(code), amount_minor });
    const id = await ama.record({ kind: "expense", account_id: usd, amount_minor: "100", rate: "12.3457",
      lines: [await part("groceries", "33"), await part("fuel", "33"), await part("fees", "34")] });
    const [sums] = await ama.query("select sum(base_minor)::int base, sum(amount_minor)::int amount from postings where transaction_id = $1", [id]);
    expect(sums).toEqual({ base: 0, amount: 0 });
  });
  test("a missing rate is flagged", async () => {
    expect((await ama.netWorth()).booked).toBe(true);
    await ama.query("insert into exchange_rates (user_id, currency, as_of, rate) values ($1, 'USD', '2026-06-30', 15)", [ama.id]);
    expect((await ama.netWorth()).booked).toBe(false);
  });
  test("a currency without decimals converts correctly", async () => {
    const cfa = await ama.account({ name: "CFA", type: "cash", currency: "XOF" }, { amount_minor: "5000", rate: "0.02" });
    expect(Number(await ama.one("select book_base_minor from account_balances where account_id = $1", [cfa]))).toBe(10000);
  });
  test("the main currency is fixed once there are transactions", () => ama.refused("select set_base_currency('USD')", [], /fixed/));
});

describe("budgets and bills", () => {
  fresh();

  test("a category and its subcategory cannot both be budgeted", async () => {
    const budget = await ama.one("insert into budgets (user_id, month) values ($1, '2026-06-01') returning id", [ama.id]);
    const add = "insert into budget_lines (user_id, budget_id, category_id, limit_minor) values ($1, $2, $3, 100)";
    await ama.query(add, [ama.id, budget, await ama.category("food")]);
    await ama.refused(add, [ama.id, budget, await ama.category("groceries")], /not both/);
  });
  test("a bill is paid once, and reversing the payment reopens it", async () => {
    const rule = await ama.one(`insert into recurring_rules (user_id, name, kind, account_id, category_id, amount_minor, frequency, anchor_on)
      values ($1, 'Rent', 'expense', $2, $3, 1000, 'monthly', '2026-06-01') returning id`, [ama.id, momo, await ama.category("rent")]);
    const [bill] = await asOwner("insert into recurring_occurrences (user_id, rule_id, due_on) values ($1, $2, '2026-06-01') returning id", [ama.id, rule]);
    const pay = async () => ama.one<string>("select settle_occurrence($1, $2)", [bill!.id, { ...(await ama.spend(momo, 1000, "rent")), client_ref: uuid(), occurred_on: "2026-06-01" }]);
    const paid = await pay();
    expect(await pay()).toBe(paid);
    await ama.reverse(paid);
    expect(await ama.one("select status from recurring_occurrences where id = $1", [bill!.id])).toBe("due");
  });
});

describe("rules that hold for the whole ledger", () => {
  test("every transaction in the database sums to zero", async () => {
    expect(await asOwner("select transaction_id from postings group by transaction_id having sum(base_minor) <> 0 or count(*) < 2")).toEqual([]);
  });
  test("net worth equals openings plus income minus expenses plus adjustments", async () => {
    const people = await asOwner(`select user_id, sum(base_minor) filter (where account_id is not null) accounts,
      -sum(base_minor) filter (where account_id is null) flows from postings group by user_id`);
    expect(people.length).toBeGreaterThan(0);
    for (const p of people) expect(p.accounts).toBe(p.flows);
  });
});
