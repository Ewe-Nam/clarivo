import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";
import { isLocalEngine, isLocalUrl } from "../../scripts/local-stack.ts";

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
