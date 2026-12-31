// The local Supabase stack in Docker, through the Supabase CLI. Run with: npm run db:start, db:stop, db:reset,
// db:status or test:local. Every command works on this computer only: extra options, such as the CLI's --remote,
// are refused, and so is a Docker that runs somewhere else.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";

// Not used by the app yet. Take a name out when a feature needs it; CI uses this same list.
const NOT_NEEDED = "studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor,storage-api";
// The stack uses well-known passwords, so its ports are opened to this computer only and not to the home network.
// Docker Engine obeys the network's setting. Docker Desktop has its own setting, so start() also tests the ports.
const NETWORK = "clarivo-local";
const PORTS = [54321, 54322, 54324];
const ENV_FILE = ".env.local";
const NAMES = { "api.url": "API", "db.url": "DB", "mailpit.url": "MAIL", "auth.publishable_key": "KEY" };

class Problem extends Error {}

const read = (command: string, args: string[]) => {
  const { status, stdout, error } = spawnSync(command, args, { encoding: "utf8", timeout: 60_000 });
  return { ok: !error && status === 0, missing: (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT", out: (stdout ?? "").trim() };
};
const cli = (...args: string[]) => ["node_modules/supabase/dist/supabase.js", ...args, "--network-id", NETWORK];

/** Shows progress. What the CLI prints at the end includes secret keys, so that is shown only when something fails. */
function supabase(...args: string[]) {
  const { status, stdout } = spawnSync(process.execPath, cli(...args), { stdio: ["inherit", "pipe", "inherit"], encoding: "utf8" });
  if (status !== 0) console.error(stdout);
  if (status !== 0) throw new Problem(`"supabase ${args.join(" ")}" failed. See "Docker problems" in docs/local-development.md.`);
}

export const isLocalEngine = (address: string) => /^(npipe|unix):\/\//.test(address);
export const isLocalUrl = (url: string) => URL.canParse(url) && ["127.0.0.1", "localhost"].includes(new URL(url).hostname);

function requireDocker() {
  const context = process.env.DOCKER_HOST ? { ok: true, missing: false, out: process.env.DOCKER_HOST } : read("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
  if (context.missing) throw new Problem("Docker is not installed, or this terminal was opened before it was. See docs/local-development.md.");
  if (!isLocalEngine(context.out)) throw new Problem("Docker is set to use another computer. Run: docker context use default");
  if (!read("docker", ["info", "--format", "{{.ServerVersion}}"]).ok) throw new Problem("Docker is not running. Open Docker Desktop and wait until it says the engine is running.");
}

function requireNetwork() {
  const option = "com.docker.network.bridge.host_binding_ipv4";
  const found = read("docker", ["network", "inspect", NETWORK, "--format", `{{index .Options "${option}"}}`]);
  if (!found.ok && !read("docker", ["network", "create", "-o", `${option}=127.0.0.1`, NETWORK]).ok) throw new Problem("The private Docker network could not be made.");
  if (found.ok && found.out !== "127.0.0.1") throw new Problem(`The Docker network ${NETWORK} is open to other computers. Run: docker network rm ${NETWORK}`);
}

const answers = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ host, port, timeout: 1_000 });
    const finish = (open: boolean) => () => (socket.destroy(), resolve(open));
    socket.on("connect", finish(true)).on("timeout", finish(false)).on("error", finish(false));
  });

/** Tries the ports on every address other computers could use for this one. Returns those that answer. */
export async function openToOthers(ports: number[]) {
  const hosts = Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).map((a) => ({ ...a, address: a.address.startsWith("fe80:") ? `${a.address}%${process.platform === "win32" ? a.scopeid : name}` : a.address })))
    .filter((a) => !a.internal).map((a) => a.address);
  const tried = await Promise.all(hosts.flatMap((host) => ports.map(async (port) => ((await answers(host, port)) ? `${host}:${port}` : ""))));
  return tried.filter(Boolean);
}

/** From lines such as "127.0.0.1:54322->5432/tcp, 9999/tcp": the open ports that are not limited to this computer. */
export const notLimited = (ports: string) => ports.split(/[,\n]/).map((p) => p.trim()).filter((p) => p.includes("->") && !/^(127\.0\.0\.1|\[::1\]):/.test(p));

/** What Docker opened is checked first, because trying the ports proves nothing while this computer is offline. */
async function requirePrivate() {
  const { ok, out } = read("docker", ["ps", "--filter", "label=com.supabase.cli.project=clarivo", "--format", "{{.Ports}}"]);
  const known = ok && out.includes("->");
  if (known && !notLimited(out).length && !(await openToOthers(PORTS)).length) return;
  supabase("stop");
  if (!known) throw new Problem("Stopped: Docker did not say which ports are open, so they could not be checked.");
  throw new Problem('Stopped: other computers on your network could reach the database. Change the Docker Desktop setting described under "Install once" in docs/local-development.md, then try again.');
}

/** The four addresses that are safe to show. The CLI also knows secret keys; those are dropped here. */
function addresses(): Record<string, string> | undefined {
  const names = Object.entries(NAMES).flatMap(([from, to]) => ["--override-name", `${from}=${to}`]);
  const { ok, out } = read(process.execPath, cli("status", "-o", "env", ...names));
  if (!ok) return undefined;
  const all = Object.fromEntries(out.split(/\r?\n/).map((line) => /^(\w+)="?(.*?)"?$/.exec(line)?.slice(1, 3) ?? ["", ""]));
  const found = Object.fromEntries(Object.values(NAMES).map((name) => [name, all[name] ?? ""]));
  const missing = Object.keys(found).filter((name) => !found[name]);
  if (missing.length) throw new Problem(`The stack is running but gave no address for ${missing.join(", ")}.`);
  return found;
}

function requireAddresses() {
  const found = addresses();
  if (!found) throw new Problem("The stack is not running. Run: npm run db:start");
  return found;
}

/** Makes .env.local the first time. An existing file is never changed, because it may hold other settings. */
function connectApp({ API, KEY }: Record<string, string>) {
  if (!existsSync(ENV_FILE)) {
    writeFileSync(ENV_FILE, `# Made by npm run db:start, for the local stack only.\nNEXT_PUBLIC_SUPABASE_URL=${API}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${KEY}\n`);
    console.log(`Made ${ENV_FILE}, so the app uses this stack.`);
  } else {
    const text = readFileSync(ENV_FILE, "utf8");
    if (!text.includes(API!) || !text.includes(KEY!)) console.log(`Note: ${ENV_FILE} does not point to this stack, so the app will use something else. Delete the file and run this again to change that.`);
  }
}

function show({ API, MAIL }: Record<string, string>) {
  console.log(`\nSupabase     ${API}\nTest emails  ${MAIL}\nDatabase     127.0.0.1:54322\n`);
}

const commands: Record<string, () => void | Promise<void>> = {
  async start() {
    requireNetwork();
    supabase("start", "-x", NOT_NEEDED);
    await requirePrivate();
    // A database kept from last time does not get newer migrations by itself.
    supabase("migration", "up");
    const found = requireAddresses();
    connectApp(found);
    show(found);
    console.log("Next: npm run dev, then open http://localhost:3000");
  },
  stop() {
    supabase("stop");
    console.log("Stopped. Your local data is kept for next time.");
  },
  async reset() {
    requireAddresses();
    supabase("db", "reset");
    await requirePrivate();
    console.log("The local database is empty again, with every migration applied.");
  },
  async status() {
    const found = requireAddresses();
    await requirePrivate();
    show(found);
    spawnSync("docker", ["ps", "--filter", "label=com.supabase.cli.project=clarivo", "--format", "table {{.Names}}\t{{.Status}}\t{{.Ports}}"], { stdio: "inherit" });
  },
  async test() {
    const { API, DB, MAIL, KEY } = requireAddresses();
    await requirePrivate();
    if (![API, DB, MAIL].every((url) => isLocalUrl(url!))) throw new Problem("The tests write and delete data, so they only run against this computer.");
    const env = { ...process.env, TEST_SUPABASE_URL: API, TEST_DATABASE_URL: DB, TEST_MAIL_URL: MAIL, TEST_SUPABASE_KEY: KEY };
    const failed = [["database", "node_modules/vitest/vitest.mjs", "run", "--project", "db"], ["browser", "node_modules/@playwright/test/cli.js", "test"]].filter(
      ([, ...args]) => spawnSync(process.execPath, args, { stdio: "inherit", env }).status !== 0,
    );
    if (failed.length) throw new Problem(`Failed on the real stack: ${failed.map(([name]) => name).join(" and ")} tests.`);
  },
};

async function main([name = "", ...extra]: string[]) {
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!command) throw new Problem(`Choose one of: ${Object.keys(commands).join(", ")}`);
  if (extra.length) throw new Problem(`This command takes no options, so it can never reach another database. Remove: ${extra.join(" ")}`);
  requireDocker();
  await command();
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  }
}
