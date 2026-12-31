/**
 * A small stand-in for Supabase, for running the end-to-end tests on a computer without Docker.
 *
 * It answers the few Auth, Data API and Mailpit requests this app makes, on top of a real Postgres 17 with the real
 * migrations, so row level security and the second-step rule are the real ones. It is not a copy of Supabase: CI runs
 * the same tests against the actual Supabase stack. Never use it outside tests.
 */
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import pg from "pg";
import { startDatabase } from "../db/server.ts";
import { totp } from "./totp.ts";

type Factor = { id: string; friendly_name: string; factor_type: "totp"; status: "unverified" | "verified"; created_at: string; updated_at: string; secret: string };
type User = { id: string; email: string; password: string; confirmed: boolean; factors: Factor[] };
type Session = { id: string; user: User; aal: "aal1" | "aal2"; refresh: string; method: string };

const port = Number(process.env.STAND_IN_PORT ?? 54391);
const database = await startDatabase();
const pool = new pg.Pool({ connectionString: database.databaseUrl });
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test", alg: "ES256", use: "sig", key_ops: ["verify"] };

const users = new Map<string, User>();
const sessions = new Map<string, Session>();
const links = new Map<string, { user: User; type: string }>();
const mail: { ID: string; to: string; HTML: string }[] = [];

class Refusal extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

const publicUser = (u: User) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: { provider: "email" }, user_metadata: {},
  email_confirmed_at: u.confirmed ? new Date().toISOString() : undefined, created_at: new Date().toISOString(), identities: [],
  factors: u.factors.map(({ secret: _secret, ...f }) => f),
});

function issue(session: Session) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: `http://127.0.0.1:${port}/auth/v1`, sub: session.user.id, aud: "authenticated", role: "authenticated", email: session.user.email,
    aal: session.aal, amr: [{ method: session.method, timestamp: now }], session_id: session.id, iat: now, exp: now + 3600 };
  const body = `${b64({ alg: "ES256", kid: "test", typ: "JWT" })}.${b64(claims)}`;
  const token = `${body}.${sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  session.refresh = randomBytes(12).toString("hex");
  return { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: claims.exp, refresh_token: session.refresh, user: publicUser(session.user) };
}
async function open(user: User, method: string) {
  const session: Session = { id: randomUUID(), user, aal: "aal1", refresh: "", method };
  sessions.set(session.id, session);
  await pool.query("insert into auth.sessions (id, user_id) values ($1, $2)", [session.id, user.id]);
  return issue(session);
}
const claimsOf = (req: IncomingMessage) => {
  const token = req.headers.authorization?.split(" ")[1]?.split(".")[1];
  return token ? JSON.parse(Buffer.from(token, "base64url").toString()) : {};
};
/** Auth looks the session up. The Data API does not: like the real one, it trusts the token and leaves the rest to the database. */
function current(req: IncomingMessage) {
  const claims = claimsOf(req);
  const session = sessions.get(claims.session_id);
  if (!session) throw new Refusal(403, "session_not_found");
  return { session };
}
function send(user: User, type: "email" | "recovery") {
  const token = randomBytes(28).toString("hex");
  links.set(token, { user, type });
  mail.unshift({ ID: randomUUID(), to: user.email, HTML: `<a href="http://127.0.0.1:3000/auth/confirm?token_hash=${token}&amp;type=${type}">link</a>` });
  const app = process.env.STAND_IN_PRINT_MAIL;
  if (app) console.log(`\nEmail to ${user.email}: ${app}/auth/confirm?token_hash=${token}&type=${type}\n`);
}
const checkPassword = (p: string) => {
  if (p.length < 10) throw new Refusal(422, "weak_password");
};

async function asPerson(claims: object, sql: string, args: unknown[]) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await client.query("set local role authenticated");
    const { rows } = await client.query(sql, args);
    await client.query("commit");
    return rows;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
const syncFactor = (user: User, f: Factor) =>
  pool.query(`insert into auth.mfa_factors values ($1, $2, 'totp', $3, now(), now()) on conflict (id) do update set status = excluded.status`, [f.id, user.id, f.status]);

type Body = Record<string, string>;
const routes: [string, RegExp, (body: Body, req: IncomingMessage, match: RegExpExecArray, query: URLSearchParams) => unknown][] = [
  ["GET", /^\/health$/, () => ({ ok: true })],
  ["GET", /^\/auth\/v1\/\.well-known\/jwks\.json$/, () => ({ keys: [jwk] })],
  ["POST", /^\/auth\/v1\/signup$/, async ({ email, password }) => {
    checkPassword(password!);
    const known = users.get(email!);
    if (known) {
      if (!known.confirmed) send(known, "email");
      return { ...publicUser(known), id: randomUUID() };
    }
    const user: User = { id: randomUUID(), email: email!, password: hash(password!), confirmed: false, factors: [] };
    await pool.query("insert into auth.users (id, email) values ($1, $2)", [user.id, email]);
    users.set(email!, user);
    send(user, "email");
    return publicUser(user);
  }],
  ["POST", /^\/auth\/v1\/resend$/, ({ email }) => {
    const user = users.get(email!);
    if (user && !user.confirmed) send(user, "email");
    return {};
  }],
  ["POST", /^\/auth\/v1\/recover$/, ({ email }) => {
    const user = users.get(email!);
    if (user) send(user, "recovery");
    return {};
  }],
  ["POST", /^\/auth\/v1\/token$/, ({ email, password, refresh_token }, _req, _m, query) => {
    if (query.get("grant_type") === "refresh_token") {
      const session = [...sessions.values()].find((s) => s.refresh === refresh_token);
      if (!session) throw new Refusal(400, "refresh_token_not_found");
      return issue(session);
    }
    const user = users.get(email!);
    if (!user || user.password !== hash(password!)) throw new Refusal(400, "invalid_credentials");
    if (!user.confirmed) throw new Refusal(400, "email_not_confirmed");
    return open(user, "password");
  }],
  ["POST", /^\/auth\/v1\/verify$/, ({ token_hash, type }) => {
    const link = links.get(token_hash!);
    if (!link || link.type !== type) throw new Refusal(403, "otp_expired");
    links.delete(token_hash!);
    link.user.confirmed = true;
    return open(link.user, "otp");
  }],
  ["GET", /^\/auth\/v1\/user$/, (_b, req) => publicUser(current(req).session.user)],
  ["PUT", /^\/auth\/v1\/user$/, ({ password }, req) => {
    const { session } = current(req);
    const { user } = session;
    if (user.factors.some((f) => f.status === "verified") && session.aal !== "aal2") throw new Refusal(401, "insufficient_aal");
    checkPassword(password!);
    if (user.password === hash(password!)) throw new Refusal(422, "same_password");
    user.password = hash(password!);
    return publicUser(user);
  }],
  ["POST", /^\/auth\/v1\/logout$/, async (_b, req, _m, query) => {
    const { session } = current(req);
    const scope = query.get("scope") ?? "global";
    for (const [id, s] of sessions) if (s.user === session.user && (scope === "global" || (id === session.id) === (scope === "local"))) {
      sessions.delete(id);
      await pool.query("delete from auth.sessions where id = $1", [id]);
    }
    return null;
  }],
  ["POST", /^\/auth\/v1\/factors$/, async ({ friendly_name }, req) => {
    const { user } = current(req).session;
    const secret = [...randomBytes(32)].map((b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[b & 31]).join("");
    const now = new Date().toISOString();
    const factor: Factor = { id: randomUUID(), friendly_name: friendly_name!, factor_type: "totp", status: "unverified", created_at: now, updated_at: now, secret };
    user.factors.push(factor);
    await syncFactor(user, factor);
    return { id: factor.id, type: "totp", friendly_name, totp: { secret, uri: `otpauth://totp/Clarivo:${user.email}?secret=${secret}`,
      qr_code: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#fff"/><path fill="#000" d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 5h1v2H6z"/></svg>` } };
  }],
  ["POST", /^\/auth\/v1\/factors\/([\w-]+)\/challenge$/, () => ({ id: randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 })],
  ["POST", /^\/auth\/v1\/factors\/([\w-]+)\/verify$/, async ({ code }, req, match) => {
    const { session } = current(req);
    const factor = session.user.factors.find((f) => f.id === match[1]);
    if (!factor) throw new Refusal(404, "mfa_factor_not_found");
    if (![0, -30_000, 30_000].some((shift) => totp(factor.secret, Date.now() + shift) === code)) throw new Refusal(422, "mfa_verification_failed");
    factor.status = "verified";
    await syncFactor(session.user, factor);
    session.aal = "aal2";
    return issue(session);
  }],
  ["DELETE", /^\/auth\/v1\/factors\/([\w-]+)$/, async (_b, req, match) => {
    const { session } = current(req);
    const factor = session.user.factors.find((f) => f.id === match[1]);
    if (factor?.status === "verified" && session.aal !== "aal2") throw new Refusal(422, "insufficient_aal");
    session.user.factors = session.user.factors.filter((f) => f !== factor);
    await pool.query("delete from auth.mfa_factors where id = $1", [match[1]]);
    if (session.user.factors.length === 0) for (const s of sessions.values()) if (s.user === session.user) s.aal = "aal1";
    return { id: match[1] };
  }],
  ["GET", /^\/rest\/v1\/(\w+)$/, (_b, req, match, query) => {
    const columns = (query.get("select") ?? "").split(",").map((c) => pg.escapeIdentifier(c.trim())).join(", ");
    const filters = [...query].filter(([k]) => k !== "select" && k !== "limit");
    const where = filters.map(([k], i) => `${pg.escapeIdentifier(k)} = $${i + 1}`).join(" and ") || "true";
    return asPerson(claimsOf(req), `select ${columns} from public.${pg.escapeIdentifier(match[1]!)} where ${where}`, filters.map(([, v]) => v.replace(/^eq\./, "")));
  }],
  ["POST", /^\/rest\/v1\/rpc\/(\w+)$/, async (body, req, match) => {
    const names = Object.keys(body);
    const args = names.map((n, i) => `${pg.escapeIdentifier(n)} => $${i + 1}`).join(", ");
    const [row] = await asPerson(claimsOf(req), `select public.${pg.escapeIdentifier(match[1]!)}(${args}) result`, Object.values(body));
    return row?.result || null;
  }],
  // The two Mailpit requests the tests use.
  ["GET", /^\/api\/v1\/search$/, (_b, _r, _m, query) => ({ messages: mail.filter((m) => query.get("query") === `to:${m.to}`).map(({ ID }) => ({ ID })) })],
  ["GET", /^\/api\/v1\/message\/([\w-]+)$/, (_b, _r, match) => mail.find((m) => m.ID === match[1])],
];

async function answer(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://local");
  const reply = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(value === null ? "null" : JSON.stringify(value));
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  for (const [method, pattern, handle] of routes) {
    const match = pattern.exec(url.pathname);
    if (method !== req.method || !match) continue;
    try {
      const body = chunks.length ? (JSON.parse(Buffer.concat(chunks).toString()) as Body) : {};
      return reply(200, await handle(body, req, match, url.searchParams));
    } catch (error) {
      if (error instanceof Refusal) return reply(error.status, { code: error.status, error_code: error.code, msg: error.code });
      const { code, message } = error as { code?: string; message: string };
      return reply(400, { code, message, details: null, hint: null });
    }
  }
  console.error(`Stand-in has no answer for ${req.method} ${url.pathname}`);
  return reply(404, { msg: "not found" });
}

const server = createServer((req, res) => void answer(req, res)).listen(port, "127.0.0.1", () => console.log(`Stand-in ready on ${port}`));
const close = async () => {
  server.close();
  await pool.end();
  await database.stop();
  process.exit(0);
};
process.on("SIGINT", close);
process.on("SIGTERM", close);
