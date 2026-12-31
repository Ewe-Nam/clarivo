import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { abs, add, allocate, CURRENCIES, type CurrencyCode, formatAmount, MAX_AMOUNT, type Minor, minor, negate, parseAmount, subtract } from ".";

const currency = fc.constantFrom(...(Object.keys(CURRENCIES) as CurrencyCode[]));
const positive = fc.bigInt({ min: 1n, max: MAX_AMOUNT }).map((n) => n as Minor);
const signed = fc.bigInt({ min: -MAX_AMOUNT, max: MAX_AMOUNT }).map((n) => n as Minor);

describe("parseAmount", () => {
  test.each([
    ["45", 4500n], ["45.5", 4550n], ["0.05", 5n], [".5", 50n], ["45.", 4500n], ["1,250.00", 125000n], ["1 250", 125000n],
    ["GH₵ 20", 2000n], ["gh₵20.10", 2010n], ["GHS 7", 700n], ["  8  ", 800n], ["007", 700n], ["1,000,000", 100000000n], ["１２", 1200n],
  ])("reads %j", (text, value) => expect(parseAmount(text, "GHS")).toEqual({ ok: true, value }));

  test.each([
    ["", "empty"], ["GH₵", "empty"], ["abc", "not_a_number"], ["1,25", "not_a_number"], ["1.250,00", "not_a_number"], ["12,34,567", "not_a_number"],
    ["-5", "not_a_number"], ["1e5", "not_a_number"], ["1.2.3", "not_a_number"], [".", "not_a_number"], ["$5", "not_a_number"],
    ["1.005", "too_many_decimals"], ["0", "not_positive"], ["0.00", "not_positive"], ["100000000000.01", "too_large"], ["9".repeat(400), "too_large"],
  ])("refuses %j as %s", (text, problem) => expect(parseAmount(text, "GHS")).toEqual({ ok: false, problem }));

  test("follows the decimals of the currency", () => {
    expect(parseAmount("5000", "XOF")).toEqual({ ok: true, value: 5000n });
    expect(parseAmount("50.5", "XOF")).toEqual({ ok: false, problem: "too_many_decimals" });
  });
  test("never throws, and never accepts an amount the database would refuse", () => {
    fc.assert(fc.property(fc.oneof(fc.string(), fc.stringMatching(/^[\d., -]{0,30}$/)), currency, (text, c) => {
      const result = parseAmount(text, c);
      if (result.ok) expect(result.value > 0n && result.value <= MAX_AMOUNT).toBe(true);
    }), { numRuns: 2000 });
  });
});

describe("formatAmount", () => {
  test.each([
    [354060n, "GHS", {}, "3,540.60"], [354060n, "GHS", { symbol: true }, "GH₵3,540.60"], [-120n, "GHS", {}, "−1.20"], [5n, "GHS", {}, "0.05"],
    [0n, "GHS", { sign: "always" }, "0.00"], [420000n, "GHS", { sign: "always" }, "+4,200.00"], [-4500n, "USD", { sign: "never", symbol: true }, "$45.00"],
    [5000n, "XOF", { symbol: true }, "CFA\u00a05,000"], [-1500n, "GHS", { symbol: true }, "−GH₵15.00"],
  ] as const)("%s %s %j is %s", (value, c, options, text) => expect(formatAmount(value as Minor, c, options)).toBe(text));

  test("what is shown reads back as the same amount", () => {
    fc.assert(fc.property(positive, currency, fc.boolean(), (value, c, symbol) => {
      expect(parseAmount(formatAmount(value, c, { symbol }), c)).toEqual({ ok: true, value });
    }));
  });
});

describe("allocate", () => {
  test("ten cedis three ways", () => expect(allocate(1000n as Minor, [1n, 1n, 1n])).toEqual([334n, 333n, 333n]));
  test("parts always add up, keep the sign, and are within one unit of their exact share", () => {
    fc.assert(fc.property(signed, fc.array(fc.bigInt({ min: 0n, max: 1_000_000n }), { minLength: 1, maxLength: 20 }).filter((w) => w.some((x) => x > 0n)), (amount, weights) => {
      const parts = allocate(amount, weights);
      const total = weights.reduce((a, b) => a + b, 0n);
      expect(add(...parts)).toBe(amount);
      parts.forEach((part, i) => {
        const gap = part * total - amount * weights[i]!;
        expect((gap < 0n ? -gap : gap) < total).toBe(true);
        if (weights[i] === 0n) expect(part).toBe(0n);
      });
    }));
  });
  test("refuses weights that cannot work", () => {
    expect(() => allocate(1n as Minor, [])).toThrow(RangeError);
    expect(() => allocate(1n as Minor, [0n])).toThrow(RangeError);
    expect(() => allocate(1n as Minor, [2n, -1n])).toThrow(RangeError);
  });
});

test("reads database amounts exactly, beyond what a number can hold", () => {
  expect(minor("9007199254740993")).toBe(9007199254740993n);
  expect(minor("-12")).toBe(-12n);
  for (const bad of ["1.5", "", "1e3", " 1", "0x10"]) expect(() => minor(bad)).toThrow(RangeError);
});
test("subtracting what was added gives back the start", () => {
  fc.assert(fc.property(signed, signed, (a, b) => {
    expect(subtract(add(a, b), b)).toBe(a);
    expect(add(a, negate(a))).toBe(0n);
    expect(abs(negate(a))).toBe(abs(a));
  }));
});
