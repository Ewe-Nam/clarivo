import { supabaseSettings } from "@/lib/env";

/** Runs once when the server starts, so a missing setting stops it at once and not at the first visit. */
export function register() {
  supabaseSettings();
}
