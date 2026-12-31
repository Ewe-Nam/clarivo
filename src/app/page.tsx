import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { text } from "@/lib/i18n";
import { getSession } from "@/modules/identity";

export default async function Page() {
  if ((await getSession()).state === "signed_in") redirect("/home");
  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col gap-6 px-4 pt-8 pb-6 md:min-h-[760px] md:pt-16">
      <p className="py-2 text-lg font-bold tracking-[-0.03em]">{text.brand}</p>
      <section className="relative overflow-hidden rounded-hero bg-lemon px-6 pt-44 pb-8 text-ink">
        <svg aria-hidden="true" width="260" height="150" viewBox="140 0 260 150" fill="none" stroke="currentColor" className="pointer-events-none absolute top-0 right-0">
          <circle cx="330" cy="26" r="104" strokeWidth="14" strokeDasharray="2.4 5" opacity=".28" />
          <circle cx="330" cy="26" r="70" strokeWidth="10" opacity=".1" />
        </svg>
        <h1 className="max-w-[9em] text-2xl leading-[1.08] font-bold tracking-[-0.04em]">{text.tagline}</h1>
        <p className="mt-3 max-w-[30ch] font-medium">{text.description}</p>
      </section>
      <p className="flex items-center gap-2.5 text-sm text-soft"><Icon name="shield" />{text.noPin}</p>
      <div className="mt-auto grid gap-2">
        <ButtonLink href="/sign-up">{text.welcome.signUp}</ButtonLink>
        <ButtonLink href="/sign-in" look="plain">{text.welcome.signIn}</ButtonLink>
      </div>
    </main>
  );
}
