"use client";

import { useActionState } from "react";
import { ButtonLink, SubmitButton } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { text } from "@/lib/i18n";
import { confirmLink } from "../actions";

const t = text.confirm;

/** The page an email link opens. The link is used only when the person presses the button. */
export function ConfirmLink({ tokenHash, type }: { tokenHash?: string; type?: string }) {
  const [state, action] = useActionState(confirmLink, null);
  const reset = type === "recovery";
  const usable = Boolean(tokenHash) && (reset || type === "email");
  if (!usable || (state && !state.ok && state.code === "INVALID")) {
    return (
      <div className="flex flex-1 flex-col gap-4" role="alert">
        <Heading title={t.badTitle} lead={t.badLead} />
        <div className="mt-auto grid gap-2">
          <ButtonLink href={reset ? "/reset" : "/sign-up"}>{t.badSubmit}</ButtonLink>
          <ButtonLink look="plain" href="/sign-in">{t.badSignIn}</ButtonLink>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-1 flex-col gap-4">
      <Heading title={reset ? t.resetTitle : t.signUpTitle} lead={reset ? t.resetLead : t.signUpLead} />
      {state && !state.ok && <p role="alert" className="text-out">{state.message}</p>}
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <div className="mt-auto pt-6"><SubmitButton look="lemon">{reset ? t.resetSubmit : t.signUpSubmit}</SubmitButton></div>
    </form>
  );
}
