import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { text } from "@/lib/i18n";
import { getSession, SignOutButton, VerifyForm } from "@/modules/identity";

export const metadata: Metadata = { title: text.verify.title };

export default async function Page() {
  const session = await getSession();
  if (session.state === "signed_out") redirect("/sign-in");
  if (session.state === "signed_in") redirect("/home");
  return (
    <>
      <VerifyForm />
      <div className="-mt-4"><SignOutButton>{text.verify.other}</SignOutButton></div>
    </>
  );
}
