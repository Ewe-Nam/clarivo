import type { Metadata } from "next";
import { text } from "@/lib/i18n";
import { SignUpForm } from "@/modules/identity";

export const metadata: Metadata = { title: text.signUp.title };

export default function Page() {
  return <SignUpForm />;
}
