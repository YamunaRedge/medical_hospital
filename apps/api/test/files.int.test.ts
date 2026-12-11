import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("files");
let patientA: Client;
let patientB: Client;
let pharmacist: Client;
let editor: Client;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
const PDF = Buffer.from("%PDF-1.4\n% test document\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
const EICAR = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");

async function patient(): Promise<Client> {
  const mobile = h.uniqueMobile();
  const c = h.client("portal_patient");
  const code = await h.otpFor(c, mobile);
  expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
  return c;
}

/** Starts an upload and POSTs the bytes straight to storage, like a browser would. */
async function upload(c: Client, purpose: string, mime: string, bytes: Buffer, declared = bytes.length) {
  const start = await c.post("/v1/files/uploads", { purpose, mime, sizeBytes: declared, filename: `test-${h.tag}.bin` });
  if (start.statusCode !== 201) return { start, storage: null as Response | null, fileId: null as string | null };
  const t = start.json<{ fileId: string; url: string; fields: Record<string, string> }>();
  h.track.files.add(t.fileId);
  const form = new FormData();
  for (const [k, v] of Object.entries(t.fields)) form.append(k, v);
  form.append("file", new Blob([bytes], { type: mime }), "upload.bin");
  const storage = await fetch(t.url, { method: "POST", body: form });
  return { start, storage, fileId: t.fileId };
}

beforeAll(async () => {
  await h.start();
  patientA = await patient();
  patientB = await patient();
  pharmacist = await h.login(await h.createStaff(["pharmacist"]), "portal_pharmacy");
  editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

describe("presigned uploads to MinIO", () => {
  it("upload -> complete: real size, SHA-256, AV status, audit + event; download URL serves the bytes", async () => {
    const { storage, fileId } = await upload(patientA, "prescription", "image/png", PNG);
    expect(storage!.status).toBe(204);
    const done = await patientA.post(`/v1/files/${fileId}/complete`);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ uploaded: true, sizeBytes: PNG.length, sha256: createHash("sha256").update(PNG).digest("hex"), avStatus: "not_scanned", mime: "image/png" });
    expect((await patientA.post(`/v1/files/${fileId}/complete`)).statusCode).toBe(200); // idempotent
    const dl = (await patientA.get(`/v1/files/${fileId}/download`)).json<{ url: string }>();
    const got = Buffer.from(await (await fetch(dl.url)).arrayBuffer());
    expect(got.equals(PNG)).toBe(true);
    expect(await h.auditRows({ action: "file.upload.complete", entityId: fileId! })).toHaveLength(1);
    expect(await h.auditRows({ action: "file.download", entityId: fileId! })).toHaveLength(1);
    expect(await h.db.outboxEvent.count({ where: { type: "file.uploaded", aggregateId: fileId! } })).toBe(1);
  });

  it("re-using the upload ticket after /complete cannot change the file that is served", async () => {
    const start = (await patientA.post("/v1/files/uploads", { purpose: "prescription", mime: "image/png", sizeBytes: PNG.length, filename: "rx.png" })).json<{ fileId: string; url: string; fields: Record<string, string> }>();
    h.track.files.add(start.fileId);
    const post = (bytes: Buffer) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(start.fields)) form.append(k, v);
      form.append("file", new Blob([bytes], { type: "image/png" }), "rx.png");
      return fetch(start.url, { method: "POST", body: form });
    };
    expect((await post(PNG)).status).toBe(204);
    const done = (await patientA.post(`/v1/files/${start.fileId}/complete`)).json<{ sha256: string }>();
    // same ticket, different (malicious) bytes of the same size: storage accepts it into staging...
    const evil = Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(PNG.length - 8, 0x41)]);
    expect((await post(evil)).status).toBe(204);
    // ...but the served object is the verified one, at a key the ticket never covered
    const row = await h.db.fileObject.findUniqueOrThrow({ where: { id: start.fileId } });
    expect(row.key.startsWith("staging/")).toBe(false);
    const dl = (await patientA.get(`/v1/files/${start.fileId}/download`)).json<{ url: string }>();
    const served = Buffer.from(await (await fetch(dl.url)).arrayBuffer());
    expect(served.equals(PNG)).toBe(true);
    expect(createHash("sha256").update(served).digest("hex")).toBe(done.sha256);
    await h.deps.storage.delete(h.env.S3_BUCKET_PRIVATE, start.fields.key ?? start.fields.Key ?? "").catch(() => undefined);
  });

  it("a crash right after the claim is recovered: the next /complete re-claims and finishes", async () => {
    const { fileId } = await upload(patientA, "prescription", "image/png", PNG);
    // simulate attempt "dead" crashing after it claimed the row and copied staging
    const ver = { bucket: h.env.S3_BUCKET_PRIVATE, key: `verifying/${fileId}/dead` };
    await h.deps.storage.copy({ bucket: h.env.S3_BUCKET_PRIVATE, key: `staging/${fileId}` }, ver, "image/png");
    await h.db.fileObject.update({ where: { id: fileId! }, data: { bucket: ver.bucket, key: ver.key } });
    const done = await patientA.post(`/v1/files/${fileId}/complete`);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ uploaded: true, sha256: createHash("sha256").update(PNG).digest("hex") });
    const after = await h.db.fileObject.findUniqueOrThrow({ where: { id: fileId! } });
    expect(after.key.startsWith(`prescription/${fileId}/`)).toBe(true);
    expect(await h.deps.storage.head(h.env.S3_BUCKET_PRIVATE, `staging/${fileId}`)).toBeNull();
    await h.deps.storage.delete(ver.bucket, ver.key); // the stale attempt's copy (lifecycle would expire it)
  });

  it("a crash in the promoting state is recovered without re-verifying different bytes", async () => {
    const { fileId } = await upload(patientA, "prescription", "image/png", PNG);
    const sha = createHash("sha256").update(PNG).digest("hex");
    // attempt "p1" verified its copy and moved the row to its final key, then crashed before copying
    const ver = { bucket: h.env.S3_BUCKET_PRIVATE, key: `verifying/${fileId}/p1` };
    await h.deps.storage.copy({ bucket: h.env.S3_BUCKET_PRIVATE, key: `staging/${fileId}` }, ver, "image/png");
    await h.db.fileObject.update({ where: { id: fileId! }, data: { key: `prescription/${fileId}/p1`, sha256: sha, sizeBytes: PNG.length, avStatus: "not_scanned" } });
    const done = await patientA.post(`/v1/files/${fileId}/complete`);
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ uploaded: true, sha256: sha });
    const dl = (await patientA.get(`/v1/files/${fileId}/download`)).json<{ url: string }>();
    expect(Buffer.from(await (await fetch(dl.url)).arrayBuffer()).equals(PNG)).toBe(true);
    expect(await h.deps.storage.head(ver.bucket, ver.key)).toBeNull();
  });

  it("parallel /complete calls with a malicious re-POST in between never serve unverified bytes", async () => {
    const evil = Buffer.concat([Buffer.from("%PDF-1.4\n"), EICAR]);
    for (let round = 0; round < 4; round++) {
      const start = (await patientA.post("/v1/files/uploads", { purpose: "prescription", mime: "application/pdf", sizeBytes: Math.max(PDF.length, evil.length), filename: "rx.pdf" })).json<{ fileId: string; url: string; fields: Record<string, string> }>();
      h.track.files.add(start.fileId);
      const post = (bytes: Buffer) => {
        const form = new FormData();
        for (const [k, v] of Object.entries(start.fields)) form.append(k, v);
        form.append("file", new Blob([bytes], { type: "application/pdf" }), "rx.pdf");
        return fetch(start.url, { method: "POST", body: form });
      };
      expect((await post(PDF)).status).toBe(204);
      const results = await Promise.all([
        patientA.post(`/v1/files/${start.fileId}/complete`),
        post(evil).then(() => null),
        patientA.post(`/v1/files/${start.fileId}/complete`),
        patientA.post(`/v1/files/${start.fileId}/complete`),
      ]);
      const codes = results.filter((r) => r !== null).map((r) => r!.statusCode);
      // 200 done, 400 rejected (EICAR verified), 409 lost the claim, 404 the file was already rejected
      expect(codes.every((c) => [200, 400, 404, 409].includes(c)), String(codes)).toBe(true);
      // settle: any attempt that lost may leave the row pending; one more /complete finishes it
      let row = await h.db.fileObject.findUniqueOrThrow({ where: { id: start.fileId } });
      if (!row.uploadedAt && !row.deletedAt) {
        await patientA.post(`/v1/files/${start.fileId}/complete`);
        row = await h.db.fileObject.findUniqueOrThrow({ where: { id: start.fileId } });
      }
      if (row.uploadedAt) {
        const dl = (await patientA.get(`/v1/files/${start.fileId}/download`)).json<{ url: string }>();
        const served = Buffer.from(await (await fetch(dl.url)).arrayBuffer());
        // whatever is served was the object that attempt verified: hash matches, and it is not the EICAR file
        expect(createHash("sha256").update(served).digest("hex")).toBe(row.sha256);
        expect(served.includes(EICAR)).toBe(false);
      } else {
        expect(row.deletedAt).not.toBeNull(); // the malicious bytes were the ones verified -> rejected
      }
    }
  });
  it("uploads are staged in the private bucket (never publicly readable before verification)", async () => {
    const start = (await editor.post("/v1/files/uploads", { purpose: "media", mime: "image/png", sizeBytes: PNG.length, filename: "m.png" })).json<{ fileId: string; url: string }>();
    h.track.files.add(start.fileId);
    expect(start.url).toContain(h.env.S3_BUCKET_PRIVATE);
    const row = await h.db.fileObject.findUniqueOrThrow({ where: { id: start.fileId } });
    expect(row).toMatchObject({ bucket: h.env.S3_BUCKET_PRIVATE });
    expect(row.key.startsWith("staging/")).toBe(true);
  });

  it("IDOR: another patient gets 404 for my file (and the attempt is audited); a pharmacist may open prescriptions", async () => {
    const { fileId } = await upload(patientA, "prescription", "application/pdf", PDF);
    await patientA.post(`/v1/files/${fileId}/complete`);
    expect((await patientB.get(`/v1/files/${fileId}`)).statusCode).toBe(404);
    expect((await patientB.get(`/v1/files/${fileId}/download`)).statusCode).toBe(404);
    expect((await patientB.post(`/v1/files/${fileId}/complete`)).statusCode).toBe(404);
    expect((await h.auditRows({ action: "rbac.denied", entityId: fileId! })).length).toBe(2);
    expect((await pharmacist.get(`/v1/files/${fileId}/download`)).statusCode).toBe(200);
    // an editor holds file.read.media, not prescriptions
    expect((await editor.get(`/v1/files/${fileId}`)).statusCode).toBe(404);
  });

  it("wrong declared MIME type is refused before any upload (415)", async () => {
    const r = await patientA.post("/v1/files/uploads", { purpose: "prescription", mime: "application/x-msdownload", sizeBytes: 100, filename: "x.exe" });
    expect(r.statusCode).toBe(415);
    expect(r.json()).toMatchObject({ code: "unsupported_media_type" });
    expect((await editor.post("/v1/files/uploads", { purpose: "media", mime: "image/svg+xml", sizeBytes: 100, filename: "x.svg" })).statusCode).toBe(415);
  });

  it("declared size over the purpose limit is refused (413)", async () => {
    const r = await patientA.post("/v1/files/uploads", { purpose: "prescription", mime: "image/png", sizeBytes: 5 * 1024 * 1024 + 1, filename: "big.png" });
    expect(r.statusCode).toBe(413);
    expect(r.json()).toMatchObject({ code: "payload_too_large" });
  });

  it("storage itself refuses a body larger than declared (presigned content-length-range)", async () => {
    const { storage, fileId } = await upload(patientA, "prescription", "image/png", Buffer.concat([PNG, Buffer.alloc(5000)]), PNG.length);
    expect(storage!.status).toBe(400);
    expect(await storage!.text()).toMatch(/EntityTooLarge|too large/i);
    expect((await patientA.post(`/v1/files/${fileId}/complete`)).statusCode).toBe(409); // nothing was stored
  });

  it("storage refuses a Content-Type other than the one declared", async () => {
    const start = (await patientA.post("/v1/files/uploads", { purpose: "prescription", mime: "image/png", sizeBytes: PNG.length, filename: "a.png" })).json<{ fileId: string; url: string; fields: Record<string, string> }>();
    h.track.files.add(start.fileId);
    const form = new FormData();
    for (const [k, v] of Object.entries(start.fields)) form.append(k, k === "Content-Type" ? "text/html" : v);
    form.append("file", new Blob([PNG]), "a.png");
    expect((await fetch(start.url, { method: "POST", body: form })).status).toBe(403);
  });

  it("content that does not match the declared type is rejected at complete (415) and deleted from storage", async () => {
    const { storage, fileId } = await upload(patientA, "prescription", "image/png", PDF);
    expect(storage!.status).toBe(204);
    const r = await patientA.post(`/v1/files/${fileId}/complete`);
    expect(r.statusCode).toBe(415);
    const row = await h.db.fileObject.findUniqueOrThrow({ where: { id: fileId! } });
    expect(row.deletedAt).not.toBeNull();
    expect(await h.deps.storage.head(row.bucket, row.key)).toBeNull();
    expect(await h.db.outboxEvent.count({ where: { type: "file.rejected", aggregateId: fileId! } })).toBe(1);
  });

  it("the antivirus hook rejects the EICAR test file", async () => {
    const bytes = Buffer.concat([Buffer.from("%PDF-1.4\n"), EICAR]);
    const { fileId } = await upload(patientA, "prescription", "application/pdf", bytes);
    const r = await patientA.post(`/v1/files/${fileId}/complete`);
    expect(r.statusCode).toBe(400);
    const row = await h.db.fileObject.findUniqueOrThrow({ where: { id: fileId! } });
    expect(row).toMatchObject({ avStatus: "infected" });
    expect(row.deletedAt).not.toBeNull();
  });

  it("purposes the role may not upload are refused (403); server-only purposes are refused (400)", async () => {
    expect((await patientA.post("/v1/files/uploads", { purpose: "lab_report", mime: "application/pdf", sizeBytes: 100, filename: "r.pdf" })).statusCode).toBe(403);
    expect((await editor.post("/v1/files/uploads", { purpose: "receipt", mime: "application/pdf", sizeBytes: 100, filename: "r.pdf" })).statusCode).toBe(400);
  });

  it("media goes to the public bucket and is readable by editors", async () => {
    const { fileId } = await upload(editor, "media", "image/png", PNG);
    expect((await editor.post(`/v1/files/${fileId}/complete`)).statusCode).toBe(200);
    const row = await h.db.fileObject.findUniqueOrThrow({ where: { id: fileId! } });
    expect(row.bucket).toBe(h.env.S3_BUCKET_PUBLIC);
    expect(row.key).not.toContain(h.tag); // keys never derive from the user's filename
  });
});
