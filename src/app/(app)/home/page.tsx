import type { Metadata } from "next";
import { formatMonth, today } from "@/lib/dates";
import { text } from "@/lib/i18n";
import { requirePerson } from "@/modules/identity";

export const metadata: Metadata = { title: text.nav.home };

export default async function Page() {
  const person = await requirePerson();
  return (
    <>
      <header className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-chart-2 font-bold text-ink">
          {(person.displayName ?? person.email).charAt(0).toUpperCase()}
        </span>
        <div>
          <h1 className="font-semibold">{text.home.hello(person.displayName)}</h1>
          <p className="text-sm text-muted">{formatMonth(today(person.timeZone), person.locale)}</p>
        </div>
      </header>
      <section className="rounded-hero bg-lemon px-6 py-8 text-ink">
        <h2 className="text-xl leading-tight font-bold tracking-[-0.03em]">{text.home.emptyTitle}</h2>
        <p className="mt-2 max-w-[36ch] font-medium">{text.home.emptyLead}</p>
      </section>
    </>
  );
}
