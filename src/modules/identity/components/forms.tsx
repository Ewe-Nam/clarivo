"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Heading } from "@/components/ui/heading";
import { Icon } from "@/components/ui/icon";
import { text } from "@/lib/i18n";
import { type FormState, requestReset, resendConfirmation, setNewPassword, signIn, signUp, verifySecondStep } from "../actions";

const errorsOf = (state: FormState) => (state && !state.ok ? { message: state.message, fields: state.fields ?? {} } : { message: "", fields: {} as Record<string, string> });
type Action = (state: FormState, form: FormData) => Promise<FormState>;

const EmailField = ({ state }: { state: FormState }) => (
  <Field label={text.fields.email} name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required
    defaultValue={state?.email} error={errorsOf(state).fields.email} />
);
export const CodeField = ({ error }: { error?: string }) => (
  <Field label={text.fields.code} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required error={error} className="tracking-[0.2em]" />
);
const Aside = ({ question, href, label }: { question: string; href: string; label: string }) => (
  <p className="text-center text-sm text-soft">
    {question} <Link href={href} className="inline-block py-2 font-semibold text-text underline underline-offset-4">{label}</Link>
  </p>
);

/** Shown after a link is sent. The email address stays in the page and never goes into its web address. */
function Sent({ email, lead, again }: { email: string; lead: string; again: Action }) {
  const [state, action] = useActionState(again, null);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <span className="mt-8 grid size-[92px] place-items-center rounded-full bg-lemon text-ink"><Icon name="mail" size={40} /></span>
      <div role="status"><Heading title={text.sent.title} lead={lead} /></div>
      <p className="text-sm text-muted">{text.sent.nothing}</p>
      <FormMessage message={errorsOf(state).message} />
      <FormMessage good message={state?.ok ? text.sent.resent : undefined} />
      <form action={action} className="mt-auto">
        <input type="hidden" name="email" value={email} />
        <SubmitButton look="plain">{text.sent.again}</SubmitButton>
      </form>
    </div>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState(signUp, null);
  if (state?.ok && state.data.sentTo) return <Sent email={state.data.sentTo} lead={text.sent.signUp(state.data.sentTo)} again={resendConfirmation} />;
  const { message, fields } = errorsOf(state);
  return (
    <form action={action} noValidate className="flex flex-1 flex-col gap-3.5">
      <Heading title={text.signUp.title} />
      <FormMessage message={message} />
      <EmailField state={state} />
      <Field label={text.fields.password} name="password" type="password" autoComplete="new-password" required hint={text.passwordHint} error={fields.password} />
      <p className="flex items-center gap-2.5 text-sm text-soft"><Icon name="shield" />{text.noPin}</p>
      <div className="mt-auto grid gap-2 pt-6">
        <SubmitButton>{text.signUp.submit}</SubmitButton>
        <Aside question={text.signUp.have} href="/sign-in" label={text.signUp.signIn} />
      </div>
    </form>
  );
}

export function SignInForm() {
  const [state, action] = useActionState(signIn, null);
  const { message, fields } = errorsOf(state);
  return (
    <form action={action} noValidate className="flex flex-1 flex-col gap-3.5">
      <Heading title={text.signIn.title} />
      <FormMessage message={message} />
      <EmailField state={state} />
      <Field label={text.fields.password} name="password" type="password" autoComplete="current-password" required error={fields.password} />
      <Link href="/reset" className="self-start py-3 text-sm font-semibold underline underline-offset-4">{text.signIn.forgot}</Link>
      <div className="mt-auto grid gap-2 pt-6">
        <SubmitButton>{text.signIn.submit}</SubmitButton>
        <Aside question={text.signIn.none} href="/sign-up" label={text.signIn.signUp} />
      </div>
    </form>
  );
}

export function ResetForm() {
  const [state, action] = useActionState(requestReset, null);
  if (state?.ok && state.data.sentTo) return <Sent email={state.data.sentTo} lead={text.sent.reset(state.data.sentTo)} again={requestReset} />;
  return (
    <form action={action} noValidate className="flex flex-1 flex-col gap-3.5">
      <Heading title={text.reset.title} lead={text.reset.lead} />
      <FormMessage message={errorsOf(state).message} />
      <EmailField state={state} />
      <div className="mt-auto pt-6"><SubmitButton>{text.reset.submit}</SubmitButton></div>
    </form>
  );
}

export function VerifyForm() {
  const [state, action] = useActionState(verifySecondStep, null);
  const { message, fields } = errorsOf(state);
  return (
    <form action={action} noValidate className="flex flex-1 flex-col gap-3.5">
      <Heading title={text.verify.title} lead={text.verify.lead} />
      <FormMessage message={message} />
      <CodeField error={fields.code} />
      <div className="mt-auto pt-6"><SubmitButton>{text.verify.submit}</SubmitButton></div>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action] = useActionState(setNewPassword, null);
  const { message, fields } = errorsOf(state);
  return (
    <form action={action} noValidate className="flex flex-1 flex-col gap-3.5">
      <Heading title={text.newPassword.title} lead={text.newPassword.lead} />
      <FormMessage message={message} />
      <Field label={text.fields.newPassword} name="password" type="password" autoComplete="new-password" required hint={text.passwordHint} error={fields.password} />
      <div className="mt-auto pt-6"><SubmitButton>{text.newPassword.submit}</SubmitButton></div>
    </form>
  );
}
