import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Session cookies. The library's own default lets scripts read them; ours are HTTP-only, because no browser code
 * talks to Supabase directly.
 */
export const sessionCookies: CookieOptionsWithName = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
