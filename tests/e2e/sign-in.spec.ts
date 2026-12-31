import { expect, test } from "@playwright/test";
import { createAccount, fillSignUp, mailedLink, newEmail, newPassword, press, signIn, text } from "./helpers";
import { totp } from "./totp";

test("sign up, confirm by email, and arrive", async ({ page, request }) => {
  const [email, password] = [newEmail(), newPassword()];
  await fillSignUp(page, email, password);
  await expect(page.getByText(text.sent.signUp(email))).toBeVisible();
  expect(page.url()).not.toContain("example.com");

  await signIn(page, email, password);
  await expect(page.getByText(text.errors.notConfirmed)).toBeVisible();

  const link = await mailedLink(email, "email");
  // A mail scanner opening the link must not use it up.
  for (let i = 0; i < 2; i++) expect((await request.get(link)).ok()).toBe(true);
  await page.goto(link);
  await press(page, text.confirm.signUpSubmit);
  await expect(page).toHaveURL("/home");
  await expect(page.getByRole("heading", { name: text.home.emptyTitle })).toBeVisible();

  await page.goto(link);
  await press(page, text.confirm.signUpSubmit);
  await expect(page.getByText(text.confirm.badTitle)).toBeVisible();
});

test("the form explains what to fix and keeps the email", async ({ page }) => {
  await fillSignUp(page, "ama@", "short");
  await expect(page.getByText(text.errors.email)).toBeVisible();
  await expect(page.getByText(text.errors.passwordShort)).toBeVisible();
  await expect(page.getByLabel(text.fields.email)).toHaveValue("ama@");
  await expect(page.getByLabel(text.fields.email)).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel(text.fields.password, { exact: true })).toHaveValue("");
});

test("no form reveals whether an address has an account", async ({ page, browser }) => {
  const { email } = await createAccount(page);
  const stranger = await (await browser.newContext()).newPage();
  await fillSignUp(stranger, email, newPassword());
  await expect(stranger.getByText(text.sent.signUp(email))).toBeVisible();

  for (const address of [email, newEmail()]) {
    await signIn(stranger, address, "wrong password 1");
    await expect(stranger.getByText(text.errors.credentials)).toBeVisible();
    await stranger.goto("/reset");
    await stranger.getByLabel(text.fields.email).fill(address);
    await press(stranger, text.reset.submit);
    await expect(stranger.getByText(text.sent.reset(address))).toBeVisible();
  }
});

test("sign out, and signed-in pages are closed", async ({ page }) => {
  const { email, password } = await createAccount(page);
  await page.goto("/settings");
  await press(page, text.settings.signOut);
  await expect(page).toHaveURL("/sign-in");
  for (const path of ["/home", "/settings", "/settings/security", "/new-password", "/sign-in/verify"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL("/sign-in");
  }
  await signIn(page, email, password);
  await expect(page).toHaveURL("/home");
});

test("sign out on every device", async ({ page, browser }) => {
  const { email, password } = await createAccount(page);
  const other = await (await browser.newContext()).newPage();
  await signIn(other, email, password);
  await expect(other).toHaveURL("/home");
  await page.goto("/settings");
  await press(page, text.settings.signOutEverywhere);
  await expect(page).toHaveURL("/sign-in");
  await other.goto("/home");
  await expect(other).toHaveURL("/sign-in");
});

test("reset a forgotten password; other devices are signed out", async ({ page, browser }) => {
  const { email, password } = await createAccount(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto("/reset");
  await other.getByLabel(text.fields.email).fill(email);
  await press(other, text.reset.submit);
  await other.goto(await mailedLink(email, "recovery"));
  await press(other, text.confirm.resetSubmit);
  await expect(other).toHaveURL("/new-password");

  const next = newPassword();
  await other.getByLabel(text.fields.newPassword, { exact: true }).fill(next);
  await press(other, text.newPassword.submit);
  await expect(other).toHaveURL("/home");

  // The first device is closed at once, not when its token runs out.
  await page.goto("/home");
  await expect(page).toHaveURL("/sign-in");

  const fresh = await (await browser.newContext()).newPage();
  await signIn(fresh, email, password);
  await expect(fresh.getByText(text.errors.credentials)).toBeVisible();
  await signIn(fresh, email, next);
  await expect(fresh).toHaveURL("/home");
});

test("being signed in is not enough to change the password", async ({ page }) => {
  await createAccount(page);
  await page.goto("/new-password");
  await page.getByLabel(text.fields.newPassword, { exact: true }).fill(newPassword());
  await press(page, text.newPassword.submit);
  await expect(page.getByText(text.errors.linkFirst)).toBeVisible();
});

test("second step: turn on, needed at sign-in and after a reset, turn off", async ({ page, browser }) => {
  const { email, password } = await createAccount(page);
  await page.goto("/settings/security");
  await press(page, text.security.start);
  await expect(page.getByRole("img", { name: text.security.qrAlt })).toBeVisible();
  const secret = (await page.locator("code").innerText()).trim();
  await page.getByLabel(text.fields.code).fill("000000");
  await press(page, text.security.finish);
  await expect(page.getByText(text.errors.codeWrong)).toBeVisible();
  await page.getByLabel(text.fields.code).fill(totp(secret));
  await press(page, text.security.finish);
  await expect(page.getByText(text.security.onTitle)).toBeVisible();

  const thief = await (await browser.newContext()).newPage();
  await signIn(thief, email, password);
  await expect(thief).toHaveURL("/sign-in/verify");
  for (const path of ["/home", "/settings", "/new-password"]) {
    await thief.goto(path);
    await expect(thief, path).toHaveURL("/sign-in/verify");
  }
  await thief.getByLabel(text.fields.code).fill("000000");
  await press(thief, text.verify.submit);
  await expect(thief.getByText(text.errors.codeWrong)).toBeVisible();
  await thief.getByLabel(text.fields.code).fill(totp(secret));
  await press(thief, text.verify.submit);
  await expect(thief).toHaveURL("/home");

  // Reading someone's email is not enough either.
  const reader = await (await browser.newContext()).newPage();
  await reader.goto("/reset");
  await reader.getByLabel(text.fields.email).fill(email);
  await press(reader, text.reset.submit);
  await reader.goto(await mailedLink(email, "recovery"));
  await press(reader, text.confirm.resetSubmit);
  await expect(reader).toHaveURL("/sign-in/verify");
  await reader.getByLabel(text.fields.code).fill(totp(secret));
  await press(reader, text.verify.submit);
  await expect(reader).toHaveURL("/new-password");

  await page.goto("/settings/security");
  await page.getByLabel(text.fields.code).fill("000000");
  await press(page, text.security.stop);
  await expect(page.getByText(text.errors.codeWrong)).toBeVisible();
  await page.getByLabel(text.fields.code).fill(totp(secret));
  await press(page, text.security.stop);
  await expect(page.getByRole("button", { name: text.security.start })).toBeVisible();
});
