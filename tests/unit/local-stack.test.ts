import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { expect, test } from "vitest";
import { isLocalEngine, isLocalUrl, notLimited, openToOthers } from "../../scripts/local-stack.ts";

const run = (args: string[], env = {}) => spawnSync(process.execPath, ["scripts/local-stack.ts", ...args], { encoding: "utf8", env: { ...process.env, ...env } });

test.each([["reset", "--remote"], ["reset", "--remote=postgresql://db.example.com/postgres"], ["start", "--linked"], ["stop", "--no-backup"]])("%s %s is refused", (...args) => {
  const { status, stderr } = run(args);
  expect(status).toBe(1);
  expect(stderr).toContain("takes no options");
});
test("a Docker on another computer is refused", () => {
  const { status, stderr } = run(["reset"], { DOCKER_HOST: "tcp://192.0.2.1:2375" });
  expect(status).toBe(1);
  expect(stderr).toContain("another computer");
});
test("an unknown command is refused", () => expect(run(["constructor"]).stderr).toContain("Choose one of"));
test("only this computer counts as local", () => {
  expect(["npipe:////./pipe/docker_engine", "unix:///var/run/docker.sock"].every(isLocalEngine)).toBe(true);
  expect(["ssh://me@host", "tcp://127.0.0.1:2375", ""].some(isLocalEngine)).toBe(false);
  expect(isLocalUrl("postgresql://postgres:x@127.0.0.1:54322/postgres")).toBe(true);
  expect(isLocalUrl("postgresql://postgres:x@localhost.example.com/postgres")).toBe(false);
});

const online = Object.values(networkInterfaces()).flat().some((a) => a && !a.internal && a.family === "IPv4");
test.skipIf(!online).each([["127.0.0.1", false], ["0.0.0.0", true]])("a port on %s: open to others is %s", async (host, open) => {
  const server = createServer();
  const port = await new Promise<number>((resolve) => server.listen(0, host, () => resolve((server.address() as { port: number }).port)));
  try {
    expect((await openToOthers([port])).length > 0).toBe(open);
  } finally {
    server.close();
  }
});
test("reads which ports Docker limited to this computer", () => {
  expect(notLimited("1025/tcp, 127.0.0.1:54324->8025/tcp\n9999/tcp\n[::1]:54321->8000/tcp")).toEqual([]);
  expect(notLimited("0.0.0.0:54322->5432/tcp, [::]:54322->5432/tcp")).toHaveLength(2);
  expect(notLimited("192.168.1.30:54322->5432/tcp")).toHaveLength(1);
});
