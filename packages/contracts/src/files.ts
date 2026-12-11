import { z } from "zod";
import { Id, IsoDateTime } from "./primitives.ts";
import type { PermissionKey } from "./rbac.ts";

export const FilePurpose = z.enum(["media", "prescription", "lab_report", "resume", "application_document", "receipt", "notice", "export"]);
export type FilePurpose = z.infer<typeof FilePurpose>;

/**
 * Upload policy per purpose: allowed MIME types (checked against the declared type at
 * /uploads AND against the sniffed magic bytes at /complete), size limit, the permission
 * needed to upload, the permission that opens OTHER people's files of this purpose, and
 * the bucket. Purposes without an upload permission are produced by the server only.
 */
export const FILE_POLICY: Record<
  FilePurpose,
  { mimes: readonly string[]; maxBytes: number; upload: PermissionKey | null; readAny: PermissionKey | null; bucket: "public" | "private" }
> = {
  media: { mimes: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * 1024 * 1024, upload: "file.upload.media", readAny: "file.read.media", bucket: "public" },
  prescription: { mimes: ["image/jpeg", "image/png", "application/pdf"], maxBytes: 5 * 1024 * 1024, upload: "file.upload.prescription", readAny: "file.read.prescription", bucket: "private" },
  lab_report: { mimes: ["application/pdf"], maxBytes: 20 * 1024 * 1024, upload: "file.upload.lab_report", readAny: "file.read.lab_report", bucket: "private" },
  resume: { mimes: ["application/pdf"], maxBytes: 5 * 1024 * 1024, upload: "file.upload.resume", readAny: "file.read.resume", bucket: "private" },
  application_document: { mimes: ["application/pdf", "image/jpeg", "image/png"], maxBytes: 5 * 1024 * 1024, upload: "file.upload.application_document", readAny: "file.read.application_document", bucket: "private" },
  notice: { mimes: ["application/pdf"], maxBytes: 10 * 1024 * 1024, upload: "file.upload.notice", readAny: null, bucket: "public" },
  receipt: { mimes: ["application/pdf"], maxBytes: 2 * 1024 * 1024, upload: null, readAny: null, bucket: "private" },
  export: { mimes: ["text/csv"], maxBytes: 50 * 1024 * 1024, upload: null, readAny: null, bucket: "private" },
};

export const CreateUpload = z
  .object({
    purpose: FilePurpose,
    mime: z.string().min(3).max(100),
    sizeBytes: z.number().int().positive(),
    filename: z.string().trim().min(1).max(200),
  })
  .strict();

export const UploadTicket = z.object({
  fileId: Id,
  url: z.string().url(),
  fields: z.record(z.string()).describe("Form fields to send with the multipart POST, before the file field"),
  expiresAt: IsoDateTime,
  maxBytes: z.number().int(),
});

export const FileInfo = z.object({
  id: Id,
  purpose: FilePurpose,
  mime: z.string(),
  sizeBytes: z.number().int(),
  sha256: z.string().nullable(),
  originalName: z.string().nullable(),
  avStatus: z.enum(["pending", "clean", "infected", "not_scanned"]),
  uploaded: z.boolean(),
  createdAt: IsoDateTime,
});
export type FileInfo = z.infer<typeof FileInfo>;

export const DownloadUrl = z.object({ url: z.string().url(), expiresAt: IsoDateTime });
