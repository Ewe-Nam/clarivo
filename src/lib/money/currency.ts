/** The currencies Clarivo knows. Codes and exponents match the `currencies` table; a database test keeps them equal. */
export const CURRENCIES = {
  GHS: { symbol: "GH₵", exponent: 2, name: "Ghanaian cedi" },
  USD: { symbol: "$", exponent: 2, name: "US dollar" },
  EUR: { symbol: "€", exponent: 2, name: "Euro" },
  GBP: { symbol: "£", exponent: 2, name: "Pound sterling" },
  NGN: { symbol: "₦", exponent: 2, name: "Nigerian naira" },
  XOF: { symbol: "CFA", exponent: 0, name: "West African CFA franc" },
} as const satisfies Record<string, { symbol: string; exponent: number; name: string }>;

export type CurrencyCode = keyof typeof CURRENCIES;
export const isCurrency = (code: string): code is CurrencyCode => Object.hasOwn(CURRENCIES, code);
