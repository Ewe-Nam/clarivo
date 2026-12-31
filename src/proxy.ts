import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { supabaseSettings } from "@/lib/env";
import { sessionCookies } from "@/lib/supabase/cookies";

function contentSecurityPolicy(nonce: string, https: boolean) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // The development server adds styles without a nonce.
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/**
 * Refreshes the session and sets the security headers. It does not decide who may see what: pages, actions and the
 * database each check that for themselves.
 */
export async function proxy(request: NextRequest) {
  const { url, key } = supabaseSettings();
  const refreshed: Parameters<NextResponse["cookies"]["set"]>[] = [];
  const extraHeaders: Record<string, string> = {};

  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookies,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes, headers) {
        for (const { name, value, options } of changes) {
          request.cookies.set(name, value);
          refreshed.push([name, value, options]);
        }
        Object.assign(extraHeaders, headers);
      },
    },
  });
  // Nothing may run between creating the client and this call, or people can be signed out at random.
  await supabase.auth.getClaims();

  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce, request.nextUrl.protocol === "https:");
  const forwarded = new Headers(request.headers);
  forwarded.set("x-nonce", nonce);
  forwarded.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: forwarded } });
  for (const cookie of refreshed) response.cookies.set(...cookie);
  for (const [name, value] of Object.entries(extraHeaders)) response.headers.set(name, value);
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)"],
};
