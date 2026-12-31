import type { TestProject } from "vitest/node";
import { startDatabase } from "./server";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Uses TEST_DATABASE_URL (the Supabase stack in CI, migrations already applied) when it is set.
 * Otherwise starts a throwaway Postgres 17 and applies the migrations to it.
 */
export default async function setup(project: TestProject) {
  const given = process.env.TEST_DATABASE_URL;
  if (given) {
    if (!["localhost", "127.0.0.1"].includes(new URL(given).hostname)) {
      throw new Error("Database tests write and delete data, so they only run against a local database.");
    }
    project.provide("databaseUrl", given);
    return;
  }

  const database = await startDatabase();
  project.provide("databaseUrl", database.databaseUrl);
  return database.stop;
}
