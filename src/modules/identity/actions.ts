"use server";

import type { AuthError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { codeForDatabaseError, type ErrorCode, reportUnexpected, type Result } from "@/lib/errors";
import { text } from "@/lib/i18n";
import { sessionCookies } from "@/lib/supabase/cookies";
import { createClient } from "@/lib/supabase/server";
import { codeSchema, emailSchema, enrolCodeSchema, linkSchema, newPasswordSchema, readForm, signInSchema, signUpSchema } from "./schema";
import { requirePerson } from "./session";

type Client = Awaited<ReturnType<typeof createClient>>;
/** What a form shows next. The email comes back so that nobody has to type it twice; the password never does. */
export type FormState = (Result<{ sentTo?: string }> & { email?: string }) | null;
export type Enrolment = Result<{ factorId: string; qr: string; key: string }> | null;

const RESET_COOKIE = "clarivo-reset";
const e = text.errors;

const fail = (code: ErrorCode, message: string, rest: { fields?: Record<string, string>; email?: string } = {}) => ({ ok: false as const, code, message, ...rest });
const invalid = (fields: Record<string, string>, email?: string) => fail("INVALID", "", { fields, email });
const typedEmail = (form: FormData) => String(form.get("email") ?? "").slice(0, 254);

function explain(error: AuthError, area: string, email?: string) {
  switch (error.code) {
    case "invalid_credentials":
      return fail("NOT_ALLOWED", e.credentials, { email });
    case "email_not_confirmed":
      return fail("NOT_ALLOWED", e.notConfirmed, { email });
    case "weak_password":
      return invalid({ password: e.passwordWeak }, email);
    case "same_password":
      return invalid({ password: e.passwordSame }, email);
    case "email_address_invalid":
      return invalid({ email: e.email }, email);
    case "mfa_verification_failed":
    case "mfa_verification_rejected":
    case "mfa_challenge_expired":
      return invalid({ code: e.codeWrong });
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return fail("TOO_MANY", e.tooMany, { email });
    case "session_not_found":
    case "session_expired":
    case "bad_jwt":
    case "no_authorization":
      return fail("NOT_ALLOWED", e.expired, { email });
    default:
      return fail("UNEXPECTED", e.unexpected(reportUnexpected(area, error.code)), { email });
  }
}

/**
 * True when an email request may be answered with "sent". Supabase limits emails per address, and only for addresses
 * that have an account, so showing that limit would reveal who has one. It is logged for us instead.
 */
function looksSent(error: AuthError | null, area: string) {
  if (error?.code === "over_email_send_rate_limit") reportUnexpected(area, error.code);
  return !error || ["over_email_send_rate_limit", "user_already_exists", "email_exists", "user_not_found"].includes(error.code ?? "");
}

/** Keeps the security log. A failed entry must not lock anyone out, so it is reported and not shown. */
async function log(supabase: Client, action: "sign_in" | "sign_out_everywhere" | "password_changed" | "mfa_enabled" | "mfa_disabled") {
  const { error } = await supabase.rpc("log_security_event", { p_action: action });
  if (error) reportUnexpected(`log ${action}`, `${codeForDatabaseError(error.code)} ${error.code}`);
}

function stillSignedIn(area: string, error: AuthError) {
  reportUnexpected(area, error.code);
  return fail("UNEXPECTED", e.signOut);
}

const verifiedFactor = async (supabase: Client) => {
  const { data } = await supabase.auth.getUser();
  return data.user?.factors?.find((f) => f.status === "verified" && f.factor_type === "totp");
};

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(signUpSchema, form);
  if (!input.ok) return invalid(input.fields, typedEmail(form));
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp(input.data);
  // An address that already has an account gets the same answer, so nobody can use this form to find out who has one.
  if (error && !looksSent(error, "sign up")) return explain(error, "sign up", input.data.email);
  return { ok: true, data: { sentTo: input.data.email } };
}

export async function resendConfirmation(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(emailSchema, form);
  if (!input.ok) return invalid(input.fields);
  const { error } = await (await createClient()).auth.resend({ type: "signup", email: input.data.email });
  if (error && !looksSent(error, "resend")) return explain(error, "resend", input.data.email);
  return { ok: true, data: { sentTo: input.data.email } };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(signInSchema, form);
  if (!input.ok) return invalid(input.fields, typedEmail(form));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(input.data);
  if (error) return explain(error, "sign in", input.data.email);
  if (data.user.factors?.some((f) => f.status === "verified")) redirect("/sign-in/verify");
  await log(supabase, "sign_in");
  redirect("/home");
}

export async function verifySecondStep(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(codeSchema, form);
  if (!input.ok) return invalid(input.fields);
  const supabase = await createClient();
  const factor = await verifiedFactor(supabase);
  if (!factor) redirect("/sign-in");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: input.data.code });
  if (error) return explain(error, "second step");
  await log(supabase, "sign_in");
  redirect((await cookies()).has(RESET_COOKIE) ? "/new-password" : "/home");
}

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(emailSchema, form);
  if (!input.ok) return invalid(input.fields, typedEmail(form));
  const { error } = await (await createClient()).auth.resetPasswordForEmail(input.data.email);
  if (error && !looksSent(error, "reset")) return explain(error, "reset", input.data.email);
  return { ok: true, data: { sentTo: input.data.email } };
}

/** Uses up the one-time link. Runs on a button press, because mail scanners open links by themselves. */
export async function confirmLink(_: FormState, form: FormData): Promise<FormState> {
  const input = readForm(linkSchema, form);
  if (!input.ok) return fail("INVALID", text.confirm.badLead);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp(input.data);
  if (error) {
    const known = error.code === "otp_expired" || error.code === "validation_failed" || error.code === "user_not_found";
    return known ? fail("INVALID", text.confirm.badLead) : explain(error, "confirm link");
  }
  if (input.data.type === "email") {
    await log(supabase, "sign_in");
    redirect("/home");
  }
  // Marks this browser as coming from a reset email. Being signed in is not enough to set a new password.
  (await cookies()).set(RESET_COOKIE, "1", { ...sessionCookies, maxAge: 15 * 60 });
  redirect(data.user?.factors?.some((f) => f.status === "verified") ? "/sign-in/verify" : "/new-password");
}

export async function setNewPassword(_: FormState, form: FormData): Promise<FormState> {
  const store = await cookies();
  if (!store.has(RESET_COOKIE)) return fail("NOT_ALLOWED", e.linkFirst);
  await requirePerson();
  const input = readForm(newPasswordSchema, form);
  if (!input.ok) return invalid(input.fields);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: input.data.password });
  if (error) return explain(error, "new password");
  store.delete(RESET_COOKIE);
  await log(supabase, "password_changed");
  const others = await supabase.auth.signOut({ scope: "others" });
  if (others.error) {
    reportUnexpected("sign out others", others.error.code);
    return fail("UNEXPECTED", e.othersStillIn);
  }
  redirect("/home");
}

/** Says so when it fails: someone who believes they are signed out may hand the phone to somebody else. */
export async function signOut(): Promise<FormState> {
  const { error } = await (await createClient()).auth.signOut({ scope: "local" });
  if (error) return stillSignedIn("sign out", error);
  revalidatePath("/", "layout");
  redirect("/sign-in");
}

/** The other devices go first, so that the log entry, which needs a session, is written only once they are out. */
export async function signOutEverywhere(): Promise<FormState> {
  const supabase = await createClient();
  const others = await supabase.auth.signOut({ scope: "others" });
  if (others.error) return stillSignedIn("sign out everywhere", others.error);
  await log(supabase, "sign_out_everywhere");
  const here = await supabase.auth.signOut({ scope: "local" });
  if (here.error) return stillSignedIn("sign out everywhere", here.error);
  revalidatePath("/", "layout");
  redirect("/sign-in");
}

export async function startSecondStep(): Promise<Enrolment> {
  await requirePerson();
  const supabase = await createClient();
  // Clears set-ups that were started and never finished.
  const { data: user } = await supabase.auth.getUser();
  for (const factor of user.user?.factors ?? []) {
    if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app", issuer: text.brand });
  if (error) return explain(error, "second step set-up");
  const svg = data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, "");
  return { ok: true, data: { factorId: data.id, qr: `data:image/svg+xml,${encodeURIComponent(svg)}`, key: data.totp.secret } };
}

export async function finishSecondStep(_: FormState, form: FormData): Promise<FormState> {
  await requirePerson();
  const input = readForm(enrolCodeSchema, form);
  if (!input.ok) return invalid(input.fields);
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify(input.data);
  if (error) return explain(error, "second step set-up");
  await log(supabase, "mfa_enabled");
  revalidatePath("/settings", "layout");
  return { ok: true, data: {} };
}

/** Asks for a fresh code, so an unlocked phone is not enough to switch the protection off. */
export async function stopSecondStep(_: FormState, form: FormData): Promise<FormState> {
  await requirePerson();
  const input = readForm(codeSchema, form);
  if (!input.ok) return invalid(input.fields);
  const supabase = await createClient();
  const factor = await verifiedFactor(supabase);
  if (!factor) return { ok: true, data: {} };
  const check = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: input.data.code });
  if (check.error) return explain(check.error, "second step off");
  const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
  if (error) return explain(error, "second step off");
  await log(supabase, "mfa_disabled");
  await supabase.auth.refreshSession();
  revalidatePath("/settings", "layout");
  return { ok: true, data: {} };
}
