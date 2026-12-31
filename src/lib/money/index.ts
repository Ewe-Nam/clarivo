import { CURRENCIES, type CurrencyCode } from "./currency";

export { CURRENCIES, isCurrency, type CurrencyCode } from "./currency";

declare const minorBrand: unique symbol;
/**
 * An amount in minor units (pesewas, cents) as a bigint. Plain numbers cannot be passed where money is expected,
 * so no floating-point arithmetic can reach a balance. All arithmetic on money lives in this folder.
 */
export type Minor = bigint & { readonly [minorBrand]: true };

/** The largest single amount the database accepts: 100 billion in a currency with two decimals. */
export const MAX_AMOUNT = 10_000_000_000_000n as Minor;
export const ZERO = 0n as Minor;

/** Reads an amount sent by the database, which sends money as text. */
export function minor(value: string | bigint): Minor {
  if (typeof value === "string" && !/^-?\d{1,19}$/.test(value)) throw new RangeError("Not a whole number of minor units");
  return BigInt(value) as Minor;
}

export const add = (...amounts: Minor[]) => amounts.reduce((total, a) => total + a, 0n) as Minor;
export const subtract = (a: Minor, b: Minor) => (a - b) as Minor;
export const negate = (a: Minor) => -a as Minor;
export const abs = (a: Minor) => (a < 0n ? -a : a) as Minor;

export type ParseProblem = "empty" | "not_a_number" | "too_many_decimals" | "not_positive" | "too_large";
export type Parsed = { ok: true; value: Minor } | { ok: false; problem: ParseProblem };

/**
 * Reads what a person typed: "45", "45.5", "1,250.00", "GH₵ 1 250". The comma groups thousands and the point marks
 * decimals. Anything that could be read two ways, such as "1,25", is refused and never guessed.
 */
export function parseAmount(text: string, currency: CurrencyCode): Parsed {
  const { exponent, symbol } = CURRENCIES[currency];
  let input = text.normalize("NFKC").trim();
  for (const prefix of [symbol, currency]) {
    if (input.toUpperCase().startsWith(prefix.toUpperCase())) {
      input = input.slice(prefix.length).trim();
      break;
    }
  }
  if (input === "") return { ok: false, problem: "empty" };

  const match = /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)?(?:\.(\d*))?$/.exec(input);
  const whole = match?.[1]?.replace(/[, ]/g, "") ?? "";
  const decimals = match?.[2] ?? "";
  if (!match || (whole === "" && decimals === "")) return { ok: false, problem: "not_a_number" };
  if (decimals.length > exponent) return { ok: false, problem: "too_many_decimals" };
  if (whole.replace(/^0+/, "").length > 14) return { ok: false, problem: "too_large" };

  const value = BigInt((whole || "0") + decimals.padEnd(exponent, "0"));
  if (value === 0n) return { ok: false, problem: "not_positive" };
  if (value > MAX_AMOUNT) return { ok: false, problem: "too_large" };
  return { ok: true, value: value as Minor };
}

export type FormatOptions = {
  /** Show the currency symbol. */
  symbol?: boolean;
  /** "auto" marks negatives only; "always" also marks positives; "never" drops the sign. */
  sign?: "auto" | "always" | "never";
};

/** The one formatter for money. Uses a true minus sign and always shows every decimal the currency has. */
export function formatAmount(amount: Minor, currency: CurrencyCode, { symbol = false, sign = "auto" }: FormatOptions = {}) {
  const { exponent, symbol: mark } = CURRENCIES[currency];
  const digits = abs(amount).toString().padStart(exponent + 1, "0");
  const cut = digits.length - exponent;
  const whole = digits.slice(0, cut).replace(/\B(?=(\d{3})+$)/g, ",");
  const decimals = exponent > 0 ? `.${digits.slice(cut)}` : "";
  const prefix = sign === "never" ? "" : amount < 0n ? "\u2212" : sign === "always" && amount > 0n ? "+" : "";
  const spaced = /[A-Z]$/i.test(mark) ? `${mark}\u00a0` : mark;
  return `${prefix}${symbol ? spaced : ""}${whole}${decimals}`;
}

/**
 * Splits an amount by weight so that the parts add up to it exactly. Leftover minor units go to the largest
 * remainders, earliest first.
 */
export function allocate(amount: Minor, weights: readonly bigint[]): Minor[] {
  const total = weights.reduce((sum, w) => sum + w, 0n);
  if (weights.some((w) => w < 0n) || total <= 0n) throw new RangeError("Weights must be zero or more, and not all zero");
  const size = abs(amount);
  const parts = weights.map((w) => (size * w) / total);
  let left = size - parts.reduce((sum, p) => sum + p, 0n);
  const byRemainder = weights
    .map((w, index) => ({ index, remainder: (size * w) % total }))
    .sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
  for (const { index } of byRemainder) {
    if (left === 0n) break;
    parts[index] = parts[index]! + 1n;
    left -= 1n;
  }
  return parts.map((p) => (amount < 0n ? -p : p) as Minor);
}
