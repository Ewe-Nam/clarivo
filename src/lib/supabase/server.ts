import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseSettings } from "@/lib/env";
import { sessionCookies } from "./cookies";
import type { Database } from "./database.types";

/** A client that acts as the signed-in person, so row level security always applies. Make one per request. */
export async function createClient() {
  const store = await cookies();
  const { url, key } = supabaseSettings();
  return createServerClient<Database>(url, key, {
    cookieOptions: sessionCookies,
    cookies: {
      getAll: () => store.getAll(),
      setAll(changes) {
        try {
          for (const { name, value, options } of changes) store.set(name, value, options);
        } catch {
          // Server Components cannot write cookies. src/proxy.ts has already refreshed the session for them.
        }
      },
    },
  });
}
