import type { Metadata } from "next";
import { text } from "@/lib/i18n";
import { ResetForm } from "@/modules/identity";

export const metadata: Metadata = { title: text.reset.title };

export default function Page() {
  return <ResetForm />;
}
