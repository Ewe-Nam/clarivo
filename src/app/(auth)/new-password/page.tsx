import type { Metadata } from "next";
import { text } from "@/lib/i18n";
import { NewPasswordForm, requirePerson } from "@/modules/identity";

export const metadata: Metadata = { title: text.newPassword.title };

export default async function Page() {
  await requirePerson();
  return <NewPasswordForm />;
}
