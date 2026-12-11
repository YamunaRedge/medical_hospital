import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { EXPRESS_LOG_REDACT_PATHS } from "./logger.ts";

describe("Express logging redaction", () => {
  it("redacts passwords, OTP, tokens and patient contact fields", () => {
    let text = "";
    const log = pino({ redact: { paths: EXPRESS_LOG_REDACT_PATHS, censor: "[redacted]" } }, new Writable({ write(chunk, _encoding, callback) { text += String(chunk); callback(); } }));
    log.info({ password: "secret-password", otp: "123456", token: "jwt-token", mobile: "9876543210", email: "patient@example.com" });
    expect(text).not.toContain("secret-password");
    expect(text).not.toContain("123456");
    expect(text).not.toContain("jwt-token");
    expect(text).not.toContain("9876543210");
    expect(text).not.toContain("patient@example.com");
  });
});
