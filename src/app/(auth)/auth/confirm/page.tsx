import type { Metadata } from "next";
import { text } from "@/lib/i18n";
import { ConfirmLink } from "@/modules/identity";

// The address holds a one-time token, so it is never passed on to another page or site.
export const metadata: Metadata = { title: text.confirm.signUpTitle, referrer: "no-referrer" };

export default async function Page({ searchParams }: PageProps<"/auth/confirm">) {
  const { token_hash, type } = await searchParams;
  return <ConfirmLink tokenHash={typeof token_hash === "string" ? token_hash : undefined} type={typeof type === "string" ? type : undefined} />;
}
