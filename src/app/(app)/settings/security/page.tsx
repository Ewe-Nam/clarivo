import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { text } from "@/lib/i18n";
import { requirePerson, SecondStep } from "@/modules/identity";

export const metadata: Metadata = { title: text.security.title };

export default async function Page() {
  const person = await requirePerson();
  return (
    <>
      <Link href="/settings" aria-label={text.back} className="grid size-[46px] place-items-center rounded-full bg-surface"><Icon name="back" /></Link>
      <h1 className="text-xl leading-tight font-bold tracking-[-0.03em]">{text.security.title}</h1>
      <SecondStep on={person.secondStepOn} />
    </>
  );
}
