import { z } from "zod";

const schema = z.object({
  url: z.url({ error: "NEXT_PUBLIC_SUPABASE_URL must be a web address" }),
  key: z
    .string({ error: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing" })
    .min(1, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing")
    .refine((k) => !k.startsWith("sb_secret_"), "A secret key must never be used as the publishable key"),
});

let checked: z.infer<typeof schema> | undefined;

/** The settings the app cannot run without. Reports what is wrong without printing the values. */
export function supabaseSettings() {
  if (checked) return checked;
  // Next.js replaces these names at build time, so they must be written out in full.
  const result = schema.safeParse({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY });
  if (!result.success) throw new Error(`Settings problem: ${result.error.issues.map((i) => i.message).join("; ")}. See .env.example.`);
  return (checked = result.data);
}
