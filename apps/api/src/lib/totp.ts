/**
 * TOTP (RFC 6238, SHA-1, 6 digits, 30 s) and HOTP (RFC 4226) on node:crypto.
 * Verified against the RFC test vectors in totp.test.ts.
 */
import { createHmac, randomBytes } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, "").replace(/\s/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error("invalid base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function hotp(secret: Buffer, counter: bigint, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(counter);
  const mac = createHmac("sha1", secret).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin = ((mac[offset]! & 0x7f) << 24) | (mac[offset + 1]! << 16) | (mac[offset + 2]! << 8) | mac[offset + 3]!;
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export const TOTP_STEP_SECONDS = 30;

export const stepAt = (unixMs: number): bigint => BigInt(Math.floor(unixMs / 1000 / TOTP_STEP_SECONDS));

export function totpAt(secret: Buffer, unixMs: number, digits = 6): string {
  return hotp(secret, stepAt(unixMs), digits);
}

/**
 * Checks a code against the current step +/- `window` steps (clock drift). Returns the matched
 * step, so callers can refuse a step that was already used (replay protection).
 */
export function verifyTotp(secret: Buffer, code: string, unixMs: number, window = 1): bigint | null {
  if (!/^\d{6}$/.test(code)) return null;
  const now = stepAt(unixMs);
  for (let d = -window; d <= window; d++) {
    const step = now + BigInt(d);
    if (hotp(secret, step) === code) return step;
  }
  return null;
}

export const newTotpSecret = (): Buffer => randomBytes(20);

export function otpauthUrl(secret: Buffer, account: string, issuer = "Narayana"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${base32Encode(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_STEP_SECONDS}`;
}
