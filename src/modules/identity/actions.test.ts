import { beforeEach, expect, test, vi } from "vitest";
import { text } from "@/lib/i18n";
import { requestReset, resendConfirmation, signOut, signOutEverywhere, signUp } from "./actions";

const auth = { signUp: vi.fn(), resend: vi.fn(), resetPasswordForEmail: vi.fn(), signOut: vi.fn() };
const rpc = vi.fn();
const logged = vi.spyOn(console, "error");
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth, rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const email = "ama@example.com";
const refuse = (code: string) => ({ data: {}, error: { code } });

beforeEach(() => {
  vi.resetAllMocks();
  logged.mockImplementation(() => {});
  rpc.mockResolvedValue({ error: null });
});

const emailForms = [
  ["sign up", auth.signUp, () => signUp(null, form({ email, password: "a long enough phrase" }))],
  ["resend", auth.resend, () => resendConfirmation(null, form({ email }))],
  ["reset", auth.resetPasswordForEmail, () => requestReset(null, form({ email }))],
] as const;

test.each(emailForms)("%s: the limit on emails to one address looks like success", async (_name, call, submit) => {
  call.mockResolvedValue(refuse("over_email_send_rate_limit"));
  expect(await submit()).toEqual({ ok: true, data: { sentTo: email } });
  expect(logged).toHaveBeenCalledOnce();
  expect(JSON.stringify(logged.mock.calls)).not.toContain(email);
});
test.each(emailForms)("%s: the limit that is the same for everyone is shown", async (_name, call, submit) => {
  call.mockResolvedValue(refuse("over_request_rate_limit"));
  expect(await submit()).toMatchObject({ ok: false, message: text.errors.tooMany });
});

test("a failed sign-out is shown", async () => {
  auth.signOut.mockResolvedValue({ error: { code: "unexpected_failure" } });
  expect(await signOut()).toMatchObject({ ok: false, message: text.errors.signOut });
});
test("signing out everywhere: a failure is shown and not logged as done", async () => {
  auth.signOut.mockResolvedValue({ error: { code: "unexpected_failure" } });
  expect(await signOutEverywhere()).toMatchObject({ ok: false, message: text.errors.signOut });
  expect(rpc).not.toHaveBeenCalled();
});
test("signing out everywhere: other devices, then the log, then this one", async () => {
  auth.signOut.mockResolvedValue({ error: null });
  await expect(signOutEverywhere()).rejects.toThrow("redirect /sign-in");
  expect(auth.signOut.mock.calls).toEqual([[{ scope: "others" }], [{ scope: "local" }]]);
  expect(rpc).toHaveBeenCalledWith("log_security_event", { p_action: "sign_out_everywhere" });
});
