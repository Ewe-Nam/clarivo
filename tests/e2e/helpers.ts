import { randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { text } from "../../src/lib/i18n/index.ts";

export { text };
export const newEmail = () => `test-${randomBytes(6).toString("hex")}@example.com`;
export const newPassword = () => randomBytes(9).toString("base64url") + "aA1!";

/** The path of the newest link mailed to an address. */
export async function mailedLink(email: string, type: "email" | "recovery") {
  const mail = process.env.TEST_MAIL_URL!;
  let path = "";
  await expect.poll(async () => {
    const { messages } = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    for (const { ID } of messages) {
      const { HTML } = await (await fetch(`${mail}/api/v1/message/${ID}`)).json();
      const href = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(HTML)?.[1]?.replaceAll("&amp;", "&");
      if (href?.includes(`type=${type}`)) {
        const url = new URL(href);
        path = url.pathname + url.search;
        return true;
      }
    }
    return false;
  }, { message: `a ${type} email arrives` }).toBe(true);
  return path;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const press = (page: Page, name: string) => button(page, name).click();

export async function fillSignUp(page: Page, email: string, password: string) {
  await page.goto("/sign-up");
  await page.getByLabel(text.fields.email).fill(email);
  await page.getByLabel(text.fields.password, { exact: true }).fill(password);
  await press(page, text.signUp.submit);
}
export async function createAccount(page: Page) {
  const email = newEmail();
  const password = newPassword();
  await fillSignUp(page, email, password);
  await expect(page.getByRole("heading", { name: text.sent.title })).toBeVisible();
  await page.goto(await mailedLink(email, "email"));
  await press(page, text.confirm.signUpSubmit);
  await expect(page).toHaveURL("/home");
  return { email, password };
}
export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel(text.fields.email).fill(email);
  await page.getByLabel(text.fields.password, { exact: true }).fill(password);
  await press(page, text.signIn.submit);
}
