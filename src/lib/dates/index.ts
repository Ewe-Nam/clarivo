/** A calendar date with no time, as the ledger stores it: "2026-12-31". */
export type DateOnly = string & { readonly __date?: true };

/** Today's date where the person is. Never derived from the server's own clock zone. */
export function today(timeZone: string, now = new Date()): DateOnly {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** The first and last day of the month a date falls in. */
export function monthOf(date: DateOnly): { from: DateOnly; to: DateOnly } {
  const [year, month] = date.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = date.slice(0, 7);
  return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, "0")}` };
}

export function formatMonth(date: DateOnly, locale: string) {
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
