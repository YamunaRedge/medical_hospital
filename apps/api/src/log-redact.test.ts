/**
 * The redaction list really masks secrets, even if a future change logs request bodies.
 * (The integration log grep proves nothing leaked in practice; this proves the safety net.)
 */
import { Writable } from "node:stream";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { LOG_REDACT_PATHS, scrubUrl } from "./app.ts";

function capture() {
  const lines: string[] = [];
  const log = pino({ level: "trace", redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" } }, new Writable({ write: (c, _e, cb) => (lines.push(String(c)), cb()) }));
  return { log, text: () => lines.join("") };
}

describe("log redaction", () => {
  it("masks passwords, OTP codes, TOTP, tokens, cookies and contact data at any depth up to 3", () => {
    const { log, text } = capture();
    log.info({
      password: "P-top-level-1",
      req: { headers: { cookie: "nmh_at_x=COOKIE-VALUE-1", authorization: "Bearer TOKEN-VALUE-1" }, body: { password: "P-in-body-22", code: "482913", totp: "771204", mobile: "9876543210", newPassword: "P-new-333" } },
      refreshToken: "RT-VALUE-44",
      user: { email: "ravi@example.com", secret: "S-VALUE-55" },
    });
    const out = text();
    for (const secret of ["P-top-level-1", "COOKIE-VALUE-1", "TOKEN-VALUE-1", "P-in-body-22", "482913", "771204", "9876543210", "P-new-333", "RT-VALUE-44", "ravi@example.com", "S-VALUE-55"]) {
      expect(out, secret).not.toContain(secret);
    }
    expect(out).toContain("[redacted]");
  });

  it("removes query strings from request log URLs", () => {
    expect(scrubUrl("/v1/patients?mobile=9876543210&otp=123456")).toBe("/v1/patients");
  });
});
