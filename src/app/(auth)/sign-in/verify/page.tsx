import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/ui/button";
import { text } from "@/lib/i18n";
import { getSession, signOut, VerifyForm } from "@/modules/identity";

export const metadata: Metadata = { title: text.verify.title };

export default async function Page() {
  const session = await getSession();
  if (session.state === "signed_out") redirect("/sign-in");
  if (session.state === "signed_in") redirect("/home");
  return (
    <>
      <VerifyForm />
      <form action={signOut} className="-mt-4"><SubmitButton look="plain">{text.verify.other}</SubmitButton></form>
    </>
  );
}
