// Runs the app with a throwaway database and the Supabase stand-in, so it can be tried without Docker.
// Everything typed into it is deleted when it stops. Run with: npm run try
import { spawn } from "node:child_process";

const standIn = "http://127.0.0.1:54392";
const env = {
  ...process.env,
  STAND_IN_PORT: "54392",
  STAND_IN_PRINT_MAIL: "http://localhost:3200",
  NEXT_PUBLIC_SUPABASE_URL: standIn,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_stand_in",
};
const run = (...args: string[]) => spawn(process.execPath, args, { env, stdio: "inherit" });

const supabase = run("--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "tests/e2e/supabase-stand-in.ts");
for (let tries = 0; !(await fetch(`${standIn}/health`).then((r) => r.ok, () => false)); tries++) {
  if (tries > 120 || supabase.exitCode !== null) throw new Error("The test database did not start");
  await new Promise((resolve) => setTimeout(resolve, 250));
}
console.log("\nOpen http://localhost:3200. Emails are not sent: their links are printed here. Press Ctrl+C to stop.\n");
const app = run("node_modules/next/dist/bin/next", "dev", "-H", "localhost", "-p", "3200");
app.on("exit", () => supabase.kill());
supabase.on("exit", () => app.kill());
process.on("SIGINT", () => {}); // The two programs get Ctrl+C too, and stop by themselves.
