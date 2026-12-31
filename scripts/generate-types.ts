// Rebuilds src/lib/supabase/database.types.ts from the migrations. Run with: npm run db:types
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { startDatabase } from "../tests/db/server.ts";

const given = process.env.TEST_DATABASE_URL;
const database = given ? { databaseUrl: given, stop: async () => {} } : await startDatabase();
try {
  const types = execFileSync(process.execPath, ["node_modules/supabase/dist/supabase.js", "gen", "types", "--lang", "typescript", "--schema", "public", `--remote=${database.databaseUrl}`], { encoding: "utf8" });
  writeFileSync("src/lib/supabase/database.types.ts", types);
  console.log("Types written.");
} finally {
  await database.stop();
}
