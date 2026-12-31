import { afterAll, expect, test } from "vitest";
import { CURRENCIES, MAX_AMOUNT } from "@/lib/money";
import { asOwner, pool } from "./person";

afterAll(() => pool.end());

test("the app and the database agree on currencies", async () => {
  const rows = await asOwner<{ code: string }>("select code, name, symbol, exponent::int from currencies");
  expect(Object.fromEntries(rows.map(({ code, ...rest }) => [code, rest]))).toEqual(CURRENCIES);
});
test("the app and the database agree on the largest amount", async () => {
  const biggest = (n: bigint) => asOwner("select app.money(jsonb_build_object('a', $1::text), 'a') v", [n.toString()]);
  expect(await biggest(MAX_AMOUNT)).toEqual([{ v: MAX_AMOUNT.toString() }]);
  await expect(biggest(MAX_AMOUNT + 1n)).rejects.toThrow(/positive whole/);
});
