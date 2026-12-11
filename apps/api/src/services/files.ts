/**
 * Uploads in two steps, so file bytes never pass through the API:
 *  1. POST /files/uploads: the declared type and size are checked against the purpose's policy,
 *     a FileObject row is created (pending), and a presigned POST is returned. Its policy pins
 *     the key, the exact Content-Type and content-length-range [1, declared size], so storage
 *     itself refuses oversize bodies.
 *  2. POST /files/:id/complete: the object is frozen under a key the client cannot write, then its
 *     size, magic bytes, SHA-256 and antivirus result are checked; only then is it promoted to its
 *     final key (see completeUpload). Any failure deletes it.
 * Ownership: only the uploader, or a holder of the purpose's read-any permission, can see or
 * download a file. Everyone else gets 404 (no existence oracle).
 */
import { createHash, randomUUID } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { FILE_POLICY, type FilePurpose } from "@nmh/contracts";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { decryptBytes, encryptBytes, hmacHex, safeEqual } from "../lib/crypto.ts";
import { sniffMime } from "../lib/sniff.ts";
import { denied } from "../plugins/auth.ts";

type FileRow = Prisma.FileObjectGetPayload<object>;

export function fileOut(f: FileRow) {
  return {
    id: f.id,
    purpose: f.purpose as FilePurpose,
    mime: f.mime,
    sizeBytes: f.sizeBytes,
    sha256: f.sha256,
    originalName: f.originalName,
    avStatus: f.avStatus,
    uploaded: f.uploadedAt !== null,
    createdAt: f.createdAt.toISOString(),
  };
}

export async function createUpload(deps: Deps, req: FastifyRequest, auth: AuthContext, body: { purpose: FilePurpose; mime: string; sizeBytes: number; filename: string }) {
  const policy = FILE_POLICY[body.purpose];
  if (!policy.upload) throw new ApiError("bad_request", "Files of this kind are created by the system only");
  if (!auth.permissions.has(policy.upload)) throw await denied(deps, req, `missing ${policy.upload}`, "FileObject");
  const mime = body.mime.toLowerCase();
  if (!policy.mimes.includes(mime)) throw new ApiError("unsupported_media_type", `Allowed types: ${policy.mimes.join(", ")}`, { allowed: policy.mimes });
  if (body.sizeBytes > policy.maxBytes) throw new ApiError("payload_too_large", `Files of this kind may be at most ${Math.round(policy.maxBytes / 1024 / 1024)} MB`, { maxBytes: policy.maxBytes });

  // Uploads always land in the PRIVATE bucket under staging/ with a random key (never derived
  // from the user's filename). The client's POST policy covers only this staging key.
  const bucket = deps.storage.bucketFor("private");
  const now = deps.now();
  // The file id is minted here so the staging key can be derived from it (staging/<id>):
  // any /complete attempt can find the client's upload again after a crash.
  const id = randomUUID();
  const key = `staging/${id}`;
  const file = await deps.db.$transaction(async (tx) => {
    const f = await tx.fileObject.create({
      data: { id, bucket, key, mime, sizeBytes: body.sizeBytes, purpose: body.purpose, ownerUserId: auth.userId, originalName: body.filename.slice(0, 200) },
    });
    await writeAudit(tx, metaOf(req), { action: "file.upload.start", entity: "FileObject", entityId: f.id, after: { purpose: f.purpose, mime, declaredBytes: body.sizeBytes } });
    return f;
  });
  const post = await deps.storage.presignUpload(bucket, key, mime, body.sizeBytes, deps.config.files.uploadTtlSec);
  return { fileId: file.id, url: post.url, fields: post.fields, expiresAt: new Date(now.getTime() + deps.config.files.uploadTtlSec * 1000).toISOString(), maxBytes: body.sizeBytes };
}

async function reject(deps: Deps, req: FastifyRequest, f: FileRow, reason: string, avStatus?: "infected"): Promise<never> {
  // Only the attempt that owns the row (its key) may reject it.
  const owned = await deps.db.$transaction(async (tx) => {
    const n = await tx.fileObject.updateMany({ where: { id: f.id, key: f.key, uploadedAt: null, deletedAt: null }, data: { deletedAt: deps.now(), ...(avStatus ? { avStatus } : {}) } });
    if (n.count !== 1) return false;
    await writeAudit(tx, metaOf(req), { action: "file.upload.rejected", entity: "FileObject", entityId: f.id, after: { reason } });
    await emitEvent(tx, "file.rejected", { type: "FileObject", id: f.id }, { fileId: f.id, purpose: f.purpose, reason });
    return true;
  });
  await deps.storage.delete(f.bucket, f.key).catch(() => undefined);
  if (owned) await deps.storage.delete(deps.storage.bucketFor("private"), `staging/${f.id}`).catch(() => undefined);
  if (!owned) throw new ApiError("conflict", "This upload is being completed by another request");
  if (reason === "type_mismatch") throw new ApiError("unsupported_media_type", "The file content does not match its type");
  if (reason === "too_large") throw new ApiError("payload_too_large", "The file is larger than allowed");
  throw new ApiError("bad_request", reason === "infected" ? "The file was rejected by the virus scan" : "The upload is not valid", { reason });
}
/**
 * Freeze, verify, promote: safe under parallel /complete calls, re-POSTs and crashes.
 *
 * The client can only ever write staging/<id>. Every /complete attempt gets its own random
 * attempt id A and works on objects only it writes:
 *   1. claim:   the row's key moves (conditional update on the key it read) to verifying/<id>/<A>;
 *               an attempt that loses the claim stops (409). Then staging/<id> is copied there.
 *   2. verify:  size, magic bytes, SHA-256 and antivirus run on verifying/<id>/<A>. No one else
 *               writes that object, so the bytes verified are exactly the bytes promoted.
 *   3. promote: the row moves (conditional) to the final key <purpose>/<id>/<A> ("promoting"),
 *               the verified object is copied there, then uploadedAt is set (conditional).
 * A crashed attempt is resumed by the next /complete: a row in "promoting" re-copies from its
 * own verifying object (derivable from A) and finishes; a row in "verifying" is re-claimed and
 * starts again from staging. An attempt that lost its claim cleans up only its own objects.
 * staging/ and verifying/ leftovers expire after a day (bucket lifecycle).
 */
const attemptOf = (key: string) => key.split("/").pop() ?? "";

export async function completeUpload(deps: Deps, req: FastifyRequest, auth: AuthContext, id: string) {
  const f = await deps.db.fileObject.findUnique({ where: { id } });
  if (!f || f.ownerUserId !== auth.userId || f.deletedAt) throw new ApiError("not_found", "File not found");
  if (f.uploadedAt) return fileOut(f); // idempotent
  const policy = FILE_POLICY[f.purpose as FilePurpose];
  const privateBucket = deps.storage.bucketFor("private");
  const staging = { bucket: privateBucket, key: `staging/${f.id}` };
  const finalPrefix = `${f.purpose}/${f.id}/`;

  // Resume a promotion that crashed after the row moved to its final key.
  if (f.key.startsWith(finalPrefix)) {
    const a = attemptOf(f.key);
    const ver = { bucket: privateBucket, key: `verifying/${f.id}/${a}` };
    return promote(deps, req, f, ver, { bucket: f.bucket, key: f.key }, true);
  }

  // 1) claim + freeze
  const a = randomUUID();
  const ver = { bucket: privateBucket, key: `verifying/${f.id}/${a}` };
  const claimed = await deps.db.fileObject.updateMany({ where: { id: f.id, key: f.key, uploadedAt: null, deletedAt: null }, data: { bucket: ver.bucket, key: ver.key } });
  if (claimed.count !== 1) throw new ApiError("conflict", "This upload is being completed by another request");
  // A stale attempt's verifying copy is left alone (it may still be reading it); lifecycle removes it.
  const staged = await deps.storage.head(staging.bucket, staging.key);
  if (!staged) {
    // Nothing (left) to verify: give the row back to the staging state so the client can upload again.
    await deps.db.fileObject.updateMany({ where: { id: f.id, key: ver.key }, data: { bucket: staging.bucket, key: staging.key } });
    throw new ApiError("conflict", "Nothing has been uploaded for this file yet");
  }
  const mine = { ...f, bucket: ver.bucket, key: ver.key };
  if (staged.size > Math.min(f.sizeBytes, policy.maxBytes)) return reject(deps, req, mine, "too_large");
  await deps.storage.copy(staging, ver, f.mime);

  // 2) verify the attempt's own copy (one pass: hash everything, keep the first KiB)
  const stream = await deps.storage.readStream(ver.bucket, ver.key);
  const hash = createHash("sha256");
  const headChunks: Buffer[] = [];
  let headLen = 0;
  let total = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    hash.update(chunk);
    total += chunk.length;
    if (headLen < 1024) {
      headChunks.push(chunk);
      headLen += chunk.length;
    }
    if (total > policy.maxBytes) break;
  }
  if (total <= 0) return reject(deps, req, mine, "empty");
  if (total > Math.min(f.sizeBytes, policy.maxBytes)) return reject(deps, req, mine, "too_large");
  const first = Buffer.concat(headChunks).subarray(0, 1024);
  if (sniffMime(first) !== f.mime) return reject(deps, req, mine, "type_mismatch");
  const av = await deps.scanner.scan(first, total, () => deps.storage.readStream(ver.bucket, ver.key));
  if (av === "infected") return reject(deps, req, mine, "infected", "infected");
  const sha256 = hash.digest("hex");

  // 3) promote: row first ("promoting", conditional on still owning it), then the object, then uploadedAt.
  const fin = { bucket: deps.storage.bucketFor(policy.bucket), key: `${finalPrefix}${a}` };
  const moved = await deps.db.fileObject.updateMany({ where: { id: f.id, key: ver.key, uploadedAt: null, deletedAt: null }, data: { bucket: fin.bucket, key: fin.key, sizeBytes: total, sha256, avStatus: av } });
  if (moved.count !== 1) {
    await deps.storage.delete(ver.bucket, ver.key).catch(() => undefined);
    throw new ApiError("conflict", "This upload is being completed by another request");
  }
  return promote(deps, req, { ...f, bucket: fin.bucket, key: fin.key, sizeBytes: total, sha256, avStatus: av }, ver, fin, false);
}

/** Copies the attempt's verified object to its final key and marks the file uploaded. */
async function promote(deps: Deps, req: FastifyRequest, f: FileRow, ver: { bucket: string; key: string }, fin: { bucket: string; key: string }, resuming: boolean) {
  if (!(await deps.storage.head(fin.bucket, fin.key))) {
    if (!(await deps.storage.head(ver.bucket, ver.key))) {
      // The verified copy is gone (expired): the file cannot be finished; it must be uploaded again.
      return reject(deps, req, f, "verification_expired");
    }
    await deps.storage.copy(ver, fin, f.mime);
  }
  const done = await deps.db.$transaction(async (tx) => {
    const won = await tx.fileObject.updateMany({ where: { id: f.id, key: fin.key, uploadedAt: null, deletedAt: null }, data: { uploadedAt: deps.now() } });
    if (won.count !== 1) return null;
    await writeAudit(tx, metaOf(req), { action: "file.upload.complete", entity: "FileObject", entityId: f.id, after: { purpose: f.purpose, mime: f.mime, sizeBytes: f.sizeBytes, sha256: f.sha256, avStatus: f.avStatus, scanner: deps.scanner.name, resumed: resuming } });
    await emitEvent(tx, "file.uploaded", { type: "FileObject", id: f.id }, { fileId: f.id, purpose: f.purpose, mime: f.mime, sizeBytes: f.sizeBytes });
    return tx.fileObject.findUniqueOrThrow({ where: { id: f.id } });
  });
  await deps.storage.delete(ver.bucket, ver.key).catch(() => undefined);
  await deps.storage.delete(deps.storage.bucketFor("private"), `staging/${f.id}`).catch(() => undefined);
  const row = done ?? (await deps.db.fileObject.findUniqueOrThrow({ where: { id: f.id } }));
  if (!row.uploadedAt) throw new ApiError("conflict", "This upload is being completed by another request");
  return fileOut(row);
}
async function readable(deps: Deps, req: FastifyRequest, auth: AuthContext, id: string): Promise<FileRow> {
  const f = await deps.db.fileObject.findUnique({ where: { id } });
  if (!f || f.deletedAt) throw new ApiError("not_found", "File not found");
  if (f.ownerUserId === auth.userId) return f;
  const readAny = FILE_POLICY[f.purpose as FilePurpose].readAny;
  if (readAny && auth.permissions.has(readAny)) return f;
  // The lab may open a doctor's test slip, and only one attached to a lab order (Book Test store):
  // never a pharmacy prescription or any other upload of that kind.
  if (f.purpose === "prescription" && auth.permissions.has("lab.sample.collect") && (await deps.db.labOrder.count({ where: { rxFileId: f.id } })) > 0) return f;
  // Audit the attempt, but answer exactly like a missing file.
  await denied(deps, req, "not_owner", "FileObject", id);
  throw new ApiError("not_found", "File not found");
}

export async function getFile(deps: Deps, req: FastifyRequest, auth: AuthContext, id: string) {
  return fileOut(await readable(deps, req, auth, id));
}

export async function downloadUrl(deps: Deps, req: FastifyRequest, auth: AuthContext, id: string) {
  const f = await readable(deps, req, auth, id);
  if (!f.uploadedAt) throw new ApiError("conflict", "The upload has not been completed");
  if (f.avStatus === "infected") throw new ApiError("not_found", "File not found");
  // Encrypted files (lab reports) are only served decrypted by the API, through a signed link.
  if (f.encrypted) return signedContentUrl(deps, req, auth, f);
  const url = await deps.storage.presignDownload(f.bucket, f.key, deps.config.files.downloadTtlSec, f.originalName);
  // Access to private files is audit-logged (clinical documents).
  if (FILE_POLICY[f.purpose as FilePurpose].bucket === "private") {
    await writeAudit(deps.db, metaOf(req), { action: "file.download", entity: "FileObject", entityId: f.id, after: { purpose: f.purpose, owner: f.ownerUserId === auth.userId } });
  }
  return { url, expiresAt: new Date(deps.now().getTime() + deps.config.files.downloadTtlSec * 1000).toISOString() };
}

// ---------------------------------------------------------------- encrypted files (lab reports)

const fileAad = (id: string) => `FileObject:${id}`;
const contentSig = (deps: Deps, id: string, userId: string, exp: number) => hmacHex(deps.keys.fileUrl, `${id}.${userId}.${exp}`);

/**
 * A short-lived link that the API itself serves (GET /v1/files/:id/content). It is bound to the
 * file, the account it was issued to and an expiry; authorisation happens when it is issued.
 */
export async function signedContentUrl(deps: Deps, req: FastifyRequest, auth: AuthContext, f: { id: string; purpose: string; ownerUserId: string | null }) {
  const exp = Math.floor(deps.now().getTime() / 1000) + deps.config.reportUrlTtlSec;
  const sig = contentSig(deps, f.id, auth.userId, exp);
  await writeAudit(deps.db, metaOf(req), { action: "file.download.link", entity: "FileObject", entityId: f.id, after: { purpose: f.purpose, ttlSec: deps.config.reportUrlTtlSec } });
  return { url: `${deps.config.apiPublicUrl}/v1/files/${f.id}/content?u=${encodeURIComponent(auth.userId)}&exp=${exp}&sig=${sig}`, expiresAt: new Date(exp * 1000).toISOString() };
}

/** Verifies a signed link and returns the decrypted bytes. Any failure is 404 (no oracle). */
export async function openSignedContent(deps: Deps, req: FastifyRequest, id: string, q: { u: string; exp: number; sig: string }) {
  const nowSec = Math.floor(deps.now().getTime() / 1000);
  const valid = q.exp >= nowSec && q.exp <= nowSec + deps.config.reportUrlTtlSec + 5 && safeEqual(q.sig, contentSig(deps, id, q.u, q.exp));
  const f = valid ? await deps.db.fileObject.findUnique({ where: { id } }) : null;
  if (!f || f.deletedAt || !f.encrypted || !f.uploadedAt) {
    await writeAudit(deps.db, metaOf(req, null), { action: "file.download.refused", entity: "FileObject", entityId: id, after: { reason: valid ? "unavailable" : "bad_or_expired_link" } });
    throw new ApiError("not_found", "File not found");
  }
  const user = await deps.db.user.findUnique({ where: { id: q.u }, select: { status: true } });
  if (user?.status !== "active") throw new ApiError("not_found", "File not found");
  const blob = await deps.storage.readAll(f.bucket, f.key, FILE_POLICY[f.purpose as FilePurpose].maxBytes + 1024);
  const body = decryptBytes(deps.cipher, blob, fileAad(f.id));
  await writeAudit(deps.db, { ...metaOf(req, null), actorUserId: q.u }, { action: "file.download", entity: "FileObject", entityId: f.id, after: { purpose: f.purpose, via: "signed_link" } });
  return { body, mime: f.mime, filename: (f.originalName ?? `${f.purpose}.pdf`).replace(/[^\w.\- ]+/g, "_").slice(0, 100) };
}

/**
 * Encrypts an uploaded file at rest: reads the verified object, writes the AES-256-GCM blob under
 * a new key, marks the row encrypted, then deletes the plaintext object. Idempotent.
 */
export async function encryptAtRest(deps: Deps, fileId: string): Promise<void> {
  const f = await deps.db.fileObject.findUniqueOrThrow({ where: { id: fileId } });
  if (f.encrypted) return;
  const plain = await deps.storage.readAll(f.bucket, f.key, FILE_POLICY[f.purpose as FilePurpose].maxBytes);
  const key = `${f.purpose}/${f.id}/enc-${randomUUID()}`;
  await deps.storage.put(f.bucket, key, encryptBytes(deps.cipher, plain, fileAad(f.id)), "application/octet-stream");
  const n = await deps.db.fileObject.updateMany({ where: { id: f.id, key: f.key, encrypted: false }, data: { key, encrypted: true } });
  if (n.count !== 1) {
    await deps.storage.delete(f.bucket, key).catch(() => undefined);
    return;
  }
  await deps.storage.delete(f.bucket, f.key).catch(() => undefined);
}
