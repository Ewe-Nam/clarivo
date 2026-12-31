import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createAccount, press, text } from "./helpers";

/** Checks one screen: accessibility rules, nothing wider than the window, and controls big enough to tap. */
async function inspect(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`), name).toEqual([]);
  const problems = await page.evaluate(() => {
    const wide = document.documentElement.scrollWidth > window.innerWidth ? [`page is ${document.documentElement.scrollWidth}px wide`] : [];
    const small = [...document.querySelectorAll<HTMLElement>("main button, main a:not(p a), nav a")]
      .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 43.5)
      .map((el) => `${el.innerText} is ${el.getBoundingClientRect().height}px tall`);
    return [...wide, ...small];
  });
  expect(problems, name).toEqual([]);
  await page.screenshot({ path: `test-results/screens/${test.info().project.name.replace(" ", "-")}-${name}.png` });
}

test("screens before signing in", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [name, path] of Object.entries({ welcome: "/", "sign-up": "/sign-up", "sign-in": "/sign-in", reset: "/reset",
    confirm: `/auth/confirm?type=email&token_hash=${"a".repeat(40)}`, "bad-link": "/auth/confirm" })) {
    await page.goto(path);
    await inspect(page, name);
  }
  // Includes anything the security policy blocked.
  expect(errors).toEqual([]);
  await page.goto("/sign-up");
  await press(page, text.signUp.submit);
  await expect(page.getByText(text.errors.email)).toBeVisible();
  await inspect(page, "sign-up-errors");
  expect((await page.goto("/no-such-page"))?.status()).toBe(404);
  await inspect(page, "missing");
});

test("screens after signing in", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await createAccount(page);
  await inspect(page, "home");
  await page.goto("/settings");
  await inspect(page, "settings");
  await page.goto("/settings/security");
  await press(page, text.security.start);
  await expect(page.getByRole("img", { name: text.security.qrAlt })).toBeVisible();
  await inspect(page, "second-step");
  expect(errors).toEqual([]);
});

test("the first screen stays light", async ({ page }) => {
  const sizes: Promise<number>[] = [];
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") sizes.push(r.body().then((b) => gzipSync(b).length));
  });
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  const kilobytes = (await Promise.all(sizes)).reduce((a, b) => a + b, 0) / 1024;
  test.info().annotations.push({ type: "JavaScript", description: `${kilobytes.toFixed(0)} KB compressed` });
  console.log(`JavaScript on the first screen: ${kilobytes.toFixed(0)} KB compressed`);
  expect(kilobytes).toBeGreaterThan(10);
  expect(kilobytes).toBeLessThan(180);
});

test("security headers and cookies", async ({ page, context }) => {
  await createAccount(page);
  const nonces = new Set<string>();
  for (let i = 0; i < 2; i++) {
    const headers = (await page.goto("/home"))!.headers();
    const policy = headers["content-security-policy"]!;
    nonces.add(/'nonce-([^']+)'/.exec(policy)![1]!);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("unsafe");
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-powered-by"]).toBeUndefined();
  }
  expect(nonces.size).toBe(2);
  const session = (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).toBe("");
});
