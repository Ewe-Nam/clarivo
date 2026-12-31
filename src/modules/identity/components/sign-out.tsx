"use client";

import { type ReactNode, useActionState } from "react";
import { SubmitButton } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { type FormState, signOut, signOutEverywhere } from "../actions";

function SignOutForm({ action, children }: { action: () => Promise<FormState>; children: ReactNode }) {
  const [state, submit] = useActionState(action, null);
  return (
    <form action={submit} className="grid gap-2">
      <FormMessage message={state && !state.ok ? state.message : undefined} />
      <SubmitButton look="plain">{children}</SubmitButton>
    </form>
  );
}
export const SignOutButton = ({ children }: { children: ReactNode }) => <SignOutForm action={signOut}>{children}</SignOutForm>;
export const SignOutEverywhereButton = ({ children }: { children: ReactNode }) => <SignOutForm action={signOutEverywhere}>{children}</SignOutForm>;
