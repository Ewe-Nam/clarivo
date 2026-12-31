"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { text } from "@/lib/i18n";
import { Icon, type IconName } from "./icon";

// Only what works today. Transactions, Add and Statistics join as they are built; nothing is shown greyed out.
const ITEMS: { href: "/home" | "/settings"; label: string; icon: IconName }[] = [
  { href: "/home", label: text.nav.home, icon: "home" },
  { href: "/settings", label: text.nav.settings, icon: "settings" },
];

/** A floating bar on phones, an icon rail on tablets, a labelled sidebar on wide screens. */
export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label={text.nav.label}
      className="fixed inset-x-4 bottom-3.5 z-10 mx-auto flex h-[76px] max-w-[430px] items-center justify-around rounded-full border border-edge bg-surface md:inset-y-0 md:right-auto md:left-0 md:mx-0 md:h-auto md:w-24 md:flex-col md:justify-start md:gap-3 md:rounded-none md:border-y-0 md:border-l-0 md:bg-canvas md:pt-8 xl:w-60 xl:items-stretch xl:px-4">
      <p className="hidden px-3 pb-6 text-lg font-bold tracking-[-0.03em] xl:block">{text.brand}</p>
      {ITEMS.map(({ href, label, icon }) => {
        const here = path === href || path.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={here ? "page" : undefined}
            className={`flex min-w-[72px] flex-col items-center gap-0.5 text-xs xl:flex-row xl:gap-3 xl:rounded-full xl:p-1.5 xl:text-base ${here ? "font-bold text-text xl:bg-surface" : "font-medium text-soft"}`}>
            <span className={`grid size-[42px] place-items-center rounded-full ${here ? "bg-text text-ink" : ""}`}><Icon name={icon} size={24} filled={here && icon === "home"} /></span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
