import { expect, test } from "vitest";
import { formatMonth, monthOf, today } from ".";

test("today follows the person's time zone, not the server's", () => {
  const moment = new Date("2026-12-31T23:30:00Z");
  expect(today("Africa/Accra", moment)).toBe("2026-12-31");
  expect(today("Africa/Lagos", moment)).toBe("2027-01-01");
  expect(today("America/New_York", moment)).toBe("2026-12-31");
});
test.each([["2026-12-31", "2026-12-01", "2026-12-31"], ["2027-02-10", "2027-02-01", "2027-02-28"], ["2028-02-10", "2028-02-01", "2028-02-29"]])(
  "the month of %s", (date, from, to) => expect(monthOf(date)).toEqual({ from, to }));
test("names a month", () => expect(formatMonth("2026-12-01", "en-GH")).toBe("December 2026"));
