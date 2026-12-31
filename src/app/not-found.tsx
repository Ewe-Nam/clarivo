import { ButtonLink } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { text } from "@/lib/i18n";

export default function NotFound() {
  return (
    <main className="mx-auto grid max-w-[430px] gap-6 px-4 pt-24">
      <Heading title={text.errors.missingTitle} lead={text.errors.missingLead} />
      <ButtonLink href="/">{text.errors.goHome}</ButtonLink>
    </main>
  );
}
