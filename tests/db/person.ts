import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, inject } from "vitest";

export const pool = new pg.Pool({ connectionString: inject("databaseUrl"), max: 12 });

type Row = Record<string, unknown>;
type Payload = Record<string, unknown>;
export const uuid = randomUUID;

/** Runs as the database owner, outside every access rule. */
export const asOwner = async <T extends Row = Row>(sql: string, args: unknown[] = []) => (await pool.query<T>(sql, args)).rows;

/** Runs a statement the way Supabase does for a request: a role plus the claims of the token. */
export async function asRole<T extends Row = Row>(role: string, claims: object, sql: string, args: unknown[] = []) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query(`set local role ${role}`);
    const { rows } = await client.query<T>(sql, args);
    await client.query("commit");
    return rows;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** A signed-in user with helpers for the public database functions. */
export class Person {
  aal = "aal1";
  session: string = uuid();
  private constructor(readonly id: string) {}

  static async signUp() {
    const id = uuid();
    await asOwner("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@example.test`]);
    const person = new Person(id);
    await asOwner("insert into auth.sessions (id, user_id) values ($1, $2)", [person.session, id]);
    return person;
  }

  query<T extends Row = Row>(sql: string, args: unknown[] = []) {
    return asRole<T>("authenticated", { sub: this.id, role: "authenticated", aal: this.aal, session_id: this.session }, sql, args);
  }
  async one<T>(sql: string, args: unknown[] = []) {
    const [row] = await this.query(sql, args);
    return Object.values(row ?? {})[0] as T;
  }
  refused(sql: string, args: unknown[], why: RegExp) {
    return expect(this.query(sql, args)).rejects.toThrow(why);
  }

  record = (p: Payload) =>
    this.one<string>("select record_transaction($1)", [{ client_ref: uuid(), occurred_on: "2026-06-10", ...p }]);
  refuses = (p: Payload, why: RegExp) => expect(this.record(p)).rejects.toThrow(why);
  reverse = (id: string, reason = "wrong entry", ref: string = uuid()) =>
    this.one<string>("select reverse_transaction($1, $2, $3)", [id, reason, ref]);
  correct = (id: string, p: Payload, refs = { replacement: uuid() as string, reversal: uuid() as string }) =>
    this.one<string>("select correct_transaction($1, $2, $3, $4)", [
      id, { occurred_on: "2026-06-10", ...p, client_ref: refs.replacement }, "wrong entry", refs.reversal,
    ]);

  async account(p: Payload, opening?: Payload) {
    const id = uuid();
    await this.one("select create_account($1)", [{
      id, name: id.slice(0, 8), currency: "GHS", ...p,
      ...(opening && { opening: { client_ref: uuid(), occurred_on: "2026-06-01", direction: "increase", ...opening } }),
    }]);
    return id;
  }
  category = (code: string) => this.one<string>("select id from categories where template_code = $1", [code]);

  spend = async (account: string, amount: number, code = "groceries") => ({
    kind: "expense", account_id: account, amount_minor: String(amount),
    lines: [{ category_id: await this.category(code), amount_minor: String(amount) }],
  });

  balance = async (account: string) =>
    Number(await this.one("select balance_minor from account_balances where account_id = $1", [account]));
  async summary(from = "2026-06-01", to = "2026-06-30") {
    const [r] = await this.query("select * from period_summary($1, $2)", [from, to]);
    return { income: Number(r!.income_minor), expense: Number(r!.expense_minor), net: Number(r!.net_minor), rate: r!.savings_rate_bp };
  }
  async netWorth(on = "2026-12-31") {
    const [r] = await this.query("select * from net_worth($1)", [on]);
    return { assets: Number(r!.assets_minor), owed: Number(r!.liabilities_minor), net: Number(r!.net_minor), booked: r!.uses_booked_rate };
  }
}
