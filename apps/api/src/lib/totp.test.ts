import { describe, expect, it } from "vitest";
import { FieldCipher, deriveKey, signToken, verifyToken } from "./crypto.ts";
import { hashPassword, needsRehash, verifyAgainstDummy, verifyPassword } from "./password.ts";
import { base32Decode, base32Encode, hotp, otpauthUrl, totpAt, verifyTotp } from "./totp.ts";

// RFC 4226 appendix D and RFC 6238 appendix B (SHA-1 seed "12345678901234567890").
const seed = Buffer.from("12345678901234567890");

describe("HOTP / TOTP (RFC vectors)", () => {
  it("HOTP counters 0..9 match RFC 4226", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expected.forEach((code, i) => expect(hotp(seed, BigInt(i))).toBe(code));
  });

  it("TOTP matches RFC 6238 (truncated to 6 digits)", () => {
    // RFC values are 8 digits; the last 6 digits are the 6-digit code.
    const vectors: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
    ];
    for (const [t, code8] of vectors) {
      expect(totpAt(seed, t * 1000, 8)).toBe(code8);
      expect(totpAt(seed, t * 1000)).toBe(code8.slice(-6));
    }
  });

  it("verifies within +/-1 step and returns the step (for replay protection)", () => {
    const t = 1234567890_000;
    const code = totpAt(seed, t);
    expect(verifyTotp(seed, code, t)).toBe(41152263n);
    expect(verifyTotp(seed, code, t + 30_000)).toBe(41152263n);
    expect(verifyTotp(seed, code, t + 90_000)).toBeNull();
    expect(verifyTotp(seed, "12345", t)).toBeNull();
  });

  it("base32 round-trips and builds an otpauth URL", () => {
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(base32Decode("MZXW6YTBOI").toString()).toBe("foobar");
    expect(otpauthUrl(seed, "admin@nmh")).toMatch(/^otpauth:\/\/totp\/Narayana%3Aadmin%40nmh\?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Narayana/);
  });
});

describe("FieldCipher", () => {
  const k1 = Buffer.alloc(32, 1).toString("base64");
  const k2 = Buffer.alloc(32, 2).toString("base64");

  it("round-trips, binds the AAD, detects tampering and decrypts old key ids", () => {
    const old = new FieldCipher("k1", { k1 });
    const ct = old.encrypt("secret value", "setting:payment.key");
    expect(ct).not.toContain("secret value");
    expect(old.decrypt(ct, "setting:payment.key")).toBe("secret value");
    expect(() => old.decrypt(ct, "setting:other")).toThrow();
    const parts = ct.split(".");
    parts[4] = Buffer.from("tampered").toString("base64url");
    expect(() => old.decrypt(parts.join("."))).toThrow();
    const rotated = new FieldCipher("k2", { k1, k2 });
    expect(rotated.decrypt(ct, "setting:payment.key")).toBe("secret value");
    expect(rotated.encrypt("x").split(".")[1]).toBe("k2");
  });

  it("refuses keys that are not 32 bytes", () => {
    expect(() => new FieldCipher("k", { k: Buffer.alloc(16).toString("base64") })).toThrow(/32 bytes/);
  });
});

describe("signed tokens", () => {
  const key = deriveKey("x".repeat(40), "access");
  it("verify accepts its own tokens and rejects tampering or another key", () => {
    const t = signToken(key, { sid: "s1", exp: 123 });
    expect(verifyToken(key, t)).toEqual({ sid: "s1", exp: 123 });
    expect(verifyToken(key, `${t}x`)).toBeNull();
    expect(verifyToken(deriveKey("y".repeat(40), "access"), t)).toBeNull();
    expect(verifyToken(key, "garbage")).toBeNull();
  });
});

describe("argon2id passwords", () => {
  it("hashes with argon2id, verifies, rejects wrong passwords", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(h, "correct horse battery")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
    expect(await verifyPassword("not-a-hash", "x")).toBe(false);
    expect(await verifyAgainstDummy("anything")).toBe(false);
    expect(needsRehash(h)).toBe(false);
    expect(needsRehash("$argon2id$v=19$m=4096,t=1,p=1$abc$def")).toBe(true);
  });
});
