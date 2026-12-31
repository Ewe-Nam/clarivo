import Link from "next/link";
import type { ReactNode } from "react";
import { text } from "@/lib/i18n";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col gap-6 px-4 pt-8 pb-6 md:min-h-[760px] md:pt-16">
      <Link href="/" className="self-start py-2 text-lg font-bold tracking-[-0.03em]">{text.brand}</Link>
      {children}
    </main>
  );
}
