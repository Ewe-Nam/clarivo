import { z } from "zod";
import { text } from "@/lib/i18n";

const e = text.errors;
const email = z.string({ error: e.email }).trim().toLowerCase().max(254, e.email).pipe(z.email({ error: e.email }));
// Supabase stores passwords with bcrypt, which reads 72 bytes and ignores the rest.
const newPassword = z
  .string({ error: e.passwordShort })
  .min(10, e.passwordShort)
  .refine((p) => new TextEncoder().encode(p).length <= 72, e.passwordLong);
const code = z.string({ error: e.code }).transform((c) => c.replace(/\s/g, "")).pipe(z.string().regex(/^\d{6}$/, e.code));

export const signUpSchema = z.strictObject({ email, password: newPassword });
export const signInSchema = z.strictObject({ email, password: z.string({ error: e.passwordMissing }).min(1, e.passwordMissing).max(500, e.passwordLong) });
export const emailSchema = z.strictObject({ email });
export const newPasswordSchema = z.strictObject({ password: newPassword });
export const codeSchema = z.strictObject({ code });
export const enrolCodeSchema = z.strictObject({ code, factorId: z.uuid() });
export const linkSchema = z.strictObject({ token_hash: z.string().regex(/^[\w-]{16,200}$/), type: z.enum(["email", "recovery"]) });

/** Reads a form strictly: a field we did not ask for is refused. React's own hidden fields are skipped. */
export function readForm<S extends z.ZodType>(schema: S, form: FormData) {
  const entries = [...form.entries()].filter(([name]) => !name.startsWith("$ACTION"));
  const result = schema.safeParse(Object.fromEntries(entries));
  if (result.success) return { ok: true as const, data: result.data };
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return { ok: false as const, fields };
}
