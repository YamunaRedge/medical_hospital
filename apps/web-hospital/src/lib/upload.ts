"use client";

import { patientApi, unwrap, PH } from "./client-api";

/**
 * Uploads a file the way the API expects (BUILD_PROMPT 4.5): ask for a presigned POST, send the
 * bytes straight to storage, then ask the API to verify them (size, type sniffing, virus hook).
 * Returns the verified file id. Bytes never pass through this site or the API.
 */
export async function uploadFile(purpose: "resume" | "prescription", file: File): Promise<string> {
  const ticket = await unwrap<{ fileId: string; url: string; fields: Record<string, string> }>(
    patientApi.POST("/v1/files/uploads", { params: { header: PH }, body: { purpose, mime: file.type || "application/octet-stream", sizeBytes: file.size, filename: file.name.slice(0, 200) } as never }),
  );
  const form = new FormData();
  for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
  form.append("file", file);
  const put = await fetch(ticket.url, { method: "POST", body: form });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  await unwrap(patientApi.POST("/v1/files/{id}/complete", { params: { header: PH, path: { id: ticket.fileId } } }));
  return ticket.fileId;
}

export const UPLOAD_LIMITS = {
  resume: { mimes: ["application/pdf"], maxBytes: 5 * 1024 * 1024 },
  prescription: { mimes: ["image/jpeg", "image/png", "application/pdf"], maxBytes: 5 * 1024 * 1024 },
} as const;

export const acceptable = (purpose: keyof typeof UPLOAD_LIMITS, f: File | null | undefined) => !!f && (UPLOAD_LIMITS[purpose].mimes as readonly string[]).includes(f.type) && f.size > 0 && f.size <= UPLOAD_LIMITS[purpose].maxBytes;
