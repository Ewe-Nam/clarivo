import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === "object" ? resolve(address.port) : reject(new Error("No free port"))));
    });
  });

/** Clears folders left by runs that were stopped by force. A day old is certainly not in use. */
async function removeAbandoned() {
  for (const name of (await readdir(tmpdir())).filter((n) => n.startsWith("clarivo-db-"))) {
    const folder = path.join(tmpdir(), name);
    const made = await stat(folder).catch(() => null);
    if (made && Date.now() - made.mtimeMs > 86_400_000) await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}

/** A throwaway Postgres 17 with every migration applied. Nothing is kept after stop(). */
export async function startDatabase(migrations = process.env.TEST_MIGRATIONS_DIR ?? "supabase/migrations") {
  await removeAbandoned();
  const folder = await mkdtemp(path.join(tmpdir(), "clarivo-db-"));
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir: path.join(folder, "data"),
    port,
    user: "postgres",
    password: "local-test-only",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: () => {},
  });
  await server.initialise();
  await server.start();
  const databaseUrl = `postgres://postgres:local-test-only@127.0.0.1:${port}/postgres`;

  try {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(await readFile("tests/db/supabase-stand-in.sql", "utf8"));
    for (const file of (await readdir(migrations)).sort()) {
      await client.query(await readFile(path.join(migrations, file), "utf8"));
    }
    await client.end();
  } catch (error) {
    await server.stop();
    throw error;
  }

  return {
    databaseUrl,
    stop: async () => {
      await server.stop();
      await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
