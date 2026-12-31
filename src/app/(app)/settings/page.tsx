import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { text } from "@/lib/i18n";
import { requirePerson, signOut, signOutEverywhere } from "@/modules/identity";

const t = text.settings;
export const metadata: Metadata = { title: t.title };

export default async function Page() {
  const person = await requirePerson();
  return (
    <>
      <h1 className="text-xl font-bold tracking-[-0.03em]">{t.title}</h1>
      <p className="break-all text-soft">{person.email}</p>
      <section>
        <h2 className="mb-2 font-semibold">{t.security}</h2>
        <Link href="/settings/security" className="flex min-h-16 items-center gap-3 rounded-card bg-surface px-[18px] py-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-canvas text-lemon"><Icon name="shield" size={18} /></span>
          <span className="flex-1"><span className="block font-medium">{t.secondStep}</span><span className="block text-sm text-muted">{t.secondStepLead}</span></span>
          <span className={person.secondStepOn ? "text-in" : "text-soft"}>{person.secondStepOn ? t.secondStepOn : t.secondStepOff}</span>
          <span className="text-muted"><Icon name="forward" size={16} /></span>
        </Link>
      </section>
      <div className="grid gap-1">
        <form action={signOut}><SubmitButton look="plain"><Icon name="leave" />{t.signOut}</SubmitButton></form>
        <form action={signOutEverywhere}><SubmitButton look="plain"><Icon name="devices" />{t.signOutEverywhere}</SubmitButton></form>
      </div>
    </>
  );
}
