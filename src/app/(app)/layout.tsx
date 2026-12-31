import type { ReactNode } from "react";
import { Nav } from "@/components/ui/nav";
import { requirePerson } from "@/modules/identity";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requirePerson();
  return (
    <div className="md:pl-24 xl:pl-60">
      <main className="mx-auto flex max-w-[620px] flex-col gap-5 px-4 pt-8 pb-32 md:pb-12">{children}</main>
      <Nav />
    </div>
  );
}
