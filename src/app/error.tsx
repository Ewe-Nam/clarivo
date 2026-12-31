"use client";

import { Heading } from "@/components/ui/heading";
import { text } from "@/lib/i18n";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto grid max-w-[430px] gap-6 px-4 pt-24" role="alert">
      <Heading title={text.errors.title} lead={text.errors.lead} />
      <button type="button" onClick={reset} className="min-h-14 rounded-full bg-text font-bold text-ink">{text.errors.retry}</button>
    </main>
  );
}
