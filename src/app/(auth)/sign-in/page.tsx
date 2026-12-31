import type { Metadata } from "next";
import { text } from "@/lib/i18n";
import { SignInForm } from "@/modules/identity";

export const metadata: Metadata = { title: text.signIn.title };

export default function Page() {
  return <SignInForm />;
}
