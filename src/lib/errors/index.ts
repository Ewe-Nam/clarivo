export type ErrorCode = "NOT_ALLOWED" | "NOT_FOUND" | "INVALID" | "CONFLICT" | "TOO_MANY" | "UNEXPECTED";

/** Every Server Action returns this. Actions never throw to the browser. */
export type Result<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; fields?: Record<string, string> };

const BY_SQLSTATE: Record<string, ErrorCode> = {
  "42501": "NOT_ALLOWED",
  P0002: "NOT_FOUND",
  "22023": "INVALID",
  "23514": "INVALID",
  "23505": "CONFLICT",
  "54000": "TOO_MANY",
};
export const codeForDatabaseError = (sqlstate: string | undefined): ErrorCode => BY_SQLSTATE[sqlstate ?? ""] ?? "UNEXPECTED";

/** Writes a reference and an error code to the log, and nothing personal. The person sees the reference. */
export function reportUnexpected(area: string, code: string | undefined) {
  const reference = crypto.randomUUID().slice(0, 8);
  // eslint-disable-next-line no-console -- the one place the app writes to the server log
  console.error(JSON.stringify({ level: "error", area, code: code ?? "unknown", reference }));
  return reference;
}
