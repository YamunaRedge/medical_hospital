import pino from "pino";

export const EXPRESS_LOG_REDACT_PATHS = [
  "password",
  "currentPassword",
  "newPassword",
  "otp",
  "otpCode",
  "totp",
  "token",
  "refreshToken",
  "accessToken",
  "authorization",
  "cookie",
  "secret",
  "aadhaar",
  "mobile",
  "email",
  "*.password",
  "*.otp",
  "*.otpCode",
  "*.totp",
  "*.token",
  "*.refreshToken",
  "*.accessToken",
  "*.cookie",
  "*.authorization",
  "*.secret",
  "*.aadhaar",
  "*.mobile",
  "*.email",
];

export function createExpressLogger(level: string) {
  return pino({ level, redact: { paths: EXPRESS_LOG_REDACT_PATHS, censor: "[redacted]" }, base: { service: "nmh-api-express-foundation" } });
}
