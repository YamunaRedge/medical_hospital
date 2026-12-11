/**
 * Small crypto toolkit on node:crypto only.
 *  - random tokens (session, refresh, exchange codes)
 *  - SHA-256 / HMAC for storing tokens and OTPs (never the raw value)
 *  - HKDF to derive purpose-specific keys from SESSION_SECRET
 *  - AES-256-GCM field cipher (TOTP secrets, encrypted settings) with key ids for rotation
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString("base64url");

export const sha256Hex = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");

export const hmacHex = (key: Buffer, value: string): string => createHmac("sha256", key).update(value).digest("hex");

/** Constant-time comparison of two hex/base64 strings. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** A 32-byte key for one purpose (e.g. "otp", "access-token"), derived from the master secret. */
export function deriveKey(masterSecret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", masterSecret, "nmh-api", `nmh:${purpose}`, 32));
}

/** Header the public sites' servers send on their own page-render reads (hex of the derived site-read key). */
export const SITE_TOKEN_HEADER = "x-nmh-site-token";

/** True when the header carries the site-read token (constant-time). */
export function isSiteRead(header: string | string[] | undefined, key: Buffer): boolean {
  return typeof header === "string" && header.length > 0 && safeEqual(header, key.toString("hex"));
}

/**
 * AES-256-GCM. Ciphertext format: v1.<keyId>.<iv>.<tag>.<data> (base64url parts).
 * The key id travels with the value so keys can rotate: old ids stay decryptable.
 */
export class FieldCipher {
  private readonly keys = new Map<string, Buffer>();
  constructor(
    private readonly currentKeyId: string,
    keys: Record<string, string>, // keyId -> base64 32-byte key
  ) {
    for (const [id, b64] of Object.entries(keys)) {
      const k = Buffer.from(b64, "base64");
      if (k.length !== 32) throw new Error(`encryption key ${id} must be 32 bytes`);
      this.keys.set(id, k);
    }
    if (!this.keys.has(currentKeyId)) throw new Error(`encryption key ${currentKeyId} is not loaded`);
  }

  get keyId(): string {
    return this.currentKeyId;
  }

  currentKey(): { key: Buffer; keyId: string } {
    return { key: this.keys.get(this.currentKeyId)!, keyId: this.currentKeyId };
  }

  keyFor(keyId: string): Buffer {
    const k = this.keys.get(keyId);
    if (!k) throw new Error(`unknown encryption key ${keyId}`);
    return k;
  }

  encrypt(plaintext: string, aad = ""): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.keys.get(this.currentKeyId)!, iv);
    cipher.setAAD(Buffer.from(aad));
    const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ["v1", this.currentKeyId, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
  }

  decrypt(value: string, aad = ""): string {
    const [v, keyId, iv, tag, data] = value.split(".");
    if (v !== "v1" || !keyId || !iv || !tag || data === undefined) throw new Error("malformed ciphertext");
    const key = this.keys.get(keyId);
    if (!key) throw new Error(`unknown encryption key ${keyId}`);
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  }
}

/**
 * File encryption (lab reports): AES-256-GCM over the whole file, with the key id carried in a
 * small header so keys can rotate: "NMHE1" | keyIdLen(1) | keyId | iv(12) | tag(16) | ciphertext.
 */
const FILE_MAGIC = Buffer.from("NMHE1");

export function encryptBytes(cipher: FieldCipher, plain: Buffer, aad: string): Buffer {
  const { key, keyId } = cipher.currentKey();
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const data = Buffer.concat([c.update(plain), c.final()]);
  const id = Buffer.from(keyId);
  return Buffer.concat([FILE_MAGIC, Buffer.from([id.length]), id, iv, c.getAuthTag(), data]);
}

export function decryptBytes(cipher: FieldCipher, blob: Buffer, aad: string): Buffer {
  if (!blob.subarray(0, 5).equals(FILE_MAGIC)) throw new Error("not an encrypted file");
  const idLen = blob[5]!;
  const keyId = blob.subarray(6, 6 + idLen).toString();
  const at = 6 + idLen;
  const d = createDecipheriv("aes-256-gcm", cipher.keyFor(keyId), blob.subarray(at, at + 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(blob.subarray(at + 12, at + 28));
  return Buffer.concat([d.update(blob.subarray(at + 28)), d.final()]);
}

/** Signed, expiring token: base64url(json).base64url(hmac). Used for short-lived access cookies. */
export function signToken(key: Buffer, payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken<T>(key: Buffer, token: string): T | null {
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac("sha256", key).update(body).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
