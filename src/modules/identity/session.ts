import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Person = { id: string; email: string; displayName: string | null; locale: string; timeZone: string; secondStepOn: boolean };
type Session = { state: "signed_out" } | { state: "needs_code" } | { state: "signed_in"; person: Person };

/**
 * Who is asking. The token's signature is checked, then the profile is read with the person's own rights. The
 * database hides it once the session is closed, or until the second step is done, so neither an old token nor a
 * password alone counts as signed in.
 */
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { state: "signed_out" };

  const { data: profile, error } = await supabase.from("profiles").select("display_name, locale, timezone").eq("user_id", claims.sub).maybeSingle();
  if (error) throw new Error(`Profile could not be read (${error.code})`);
  if (profile) {
    return {
      state: "signed_in",
      person: {
        id: claims.sub,
        email: claims.email ?? "",
        displayName: profile.display_name,
        locale: profile.locale,
        timeZone: profile.timezone,
        secondStepOn: claims.aal === "aal2",
      },
    };
  }
  // No profile: the code is still to come, the session was closed from another device, or the account is gone.
  const { data: user } = await supabase.auth.getUser();
  const enrolled = user.user?.factors?.some((f) => f.status === "verified") ?? false;
  return { state: enrolled ? "needs_code" : "signed_out" };
});

/** For every signed-in page and action. */
export async function requirePerson(): Promise<Person> {
  const session = await getSession();
  if (session.state === "needs_code") redirect("/sign-in/verify");
  if (session.state === "signed_out") redirect("/sign-in");
  return session.person;
}
