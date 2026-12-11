/**
 * `pnpm --filter @nmh/api demo:reports` (API running): gives ONE seeded MOCK patient a few RELEASED
 * lab reports, the real way: as the seed's lab account over HTTP it uploads a (mock) PDF, attaches it
 * (encrypted at rest), verifies and releases it. The patient keeps some unfinished orders too, so the
 * /reports page shows both "Ready" and "Processing". Safe to run again: orders that already have a
 * released report are skipped.
 *
 * It prints the patient's mobile (and writes it to apps/web-hospital/e2e/.demo-reports.json for the
 * e2e test). Sign in on /reports with that mobile; the DEMO build fills in the sign-in code.
 */
import { writeFileSync } from "node:fs";
import { PrismaClient } from "@nmh/db";
import { DEFAULT_DEMO_PASSWORD, seedEnvFromProcess } from "@nmh/db/seed";

const env = seedEnvFromProcess(); // loads .env, refuses production
const API = process.env.DEMO_API_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`;
const PASSWORD = process.env.SEED_DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD;
const db = new PrismaClient({ datasourceUrl: env.ownerUrl });
const say = (s: string) => process.stdout.write(`${s}\n`);

/** Lab staff session (cookie jar). */
let cookie = "";
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}${path}`, { method, headers: { "x-nmh-portal": "portal_lab", ...(cookie ? { cookie } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const set = r.headers.getSetCookie().map((c) => c.split(";")[0]).filter((c) => !c!.endsWith("="));
  if (set.length) cookie = [...new Map([...cookie.split("; ").filter(Boolean), ...set].map((c) => [c!.split("=")[0], c])).values()].join("; ");
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: HTTP ${r.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** A small, valid one-page PDF (Helvetica text) marked as a SAMPLE report. */
function samplePdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, "?");
  const stream = ["BT", "/F1 18 Tf", "56 780 Td", `(${esc(lines[0]!)}) Tj`, "/F1 11 Tf", ...lines.slice(1).flatMap((l) => ["0 -22 Td", `(${esc(l)}) Tj`]), "ET"].join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function main() {
  // A MOCK patient whose mobile no other patient shares (so signing in links exactly them), with at
  // least one finished order (result entered / verified) and at least one still in progress.
  const orders = await db.labOrder.findMany({
    where: { patient: { mock: true, erasedAt: null } },
    select: { id: true, orderNo: true, status: true, patientId: true, reports: { select: { releasedAt: true } }, items: { select: { labTest: { select: { nameEn: true } }, package: { select: { nameEn: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const byPatient = new Map<string, typeof orders>();
  for (const o of orders) byPatient.set(o.patientId, [...(byPatient.get(o.patientId) ?? []), o]);
  const done = (s: string) => ["result_entered", "verified", "released"].includes(s);
  const patients = await db.patient.findMany({ where: { id: { in: [...byPatient.keys()] } }, select: { id: true, uhid: true, name: true, mobile: true, user: { select: { id: true } } }, orderBy: { uhid: "asc" } });
  const mobileCount = new Map<string, number>();
  for (const p of await db.patient.findMany({ where: { erasedAt: null }, select: { mobile: true } })) if (p.mobile) mobileCount.set(p.mobile, (mobileCount.get(p.mobile) ?? 0) + 1);
  const pick = patients.find((p) => {
    const os = byPatient.get(p.id)!;
    return !!p.mobile && mobileCount.get(p.mobile) === 1 && os.filter((o) => done(o.status)).length >= 1 && os.some((o) => !done(o.status) && o.status !== "cancelled");
  });
  if (!pick) throw new Error("No seeded patient has both finished and unfinished lab orders; run pnpm db:seed first.");
  say(`Patient: ${pick.name} (${pick.uhid}), mobile ${pick.mobile}`);

  await call("POST", "/v1/auth/login", { identifier: "demo.lab", password: PASSWORD, portal: "portal_lab" });
  let released = 0;
  for (const o of byPatient.get(pick.id)!.filter((x) => done(x.status)).slice(0, 3)) {
    if (o.reports.some((r) => r.releasedAt)) {
      say(`  ${o.orderNo}: already released, skipped`);
      released++;
      continue;
    }
    const tests = o.items.map((i) => i.labTest?.nameEn ?? i.package?.nameEn ?? "Test").join(", ");
    const pdf = samplePdf([
      "Narayana Hospital, Nellore - Laboratory report",
      "SAMPLE REPORT FOR THE DEMO - NOT A MEDICAL DOCUMENT",
      `Patient: ${pick.name}   UHID: ${pick.uhid}`,
      `Order: ${o.orderNo}`,
      `Tests: ${tests.slice(0, 80)}`,
      "Result: values are sample data",
      `Printed: ${new Date().toISOString().slice(0, 10)}`,
    ]);
    const t = await call<{ fileId: string; url: string; fields: Record<string, string> }>("POST", "/v1/files/uploads", { purpose: "lab_report", mime: "application/pdf", sizeBytes: pdf.length, filename: `report-${o.orderNo}.pdf` });
    const form = new FormData();
    for (const [k, v] of Object.entries(t.fields)) form.append(k, v);
    form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "report.pdf");
    const up = await fetch(t.url, { method: "POST", body: form });
    if (up.status >= 300) throw new Error(`storage refused the upload (HTTP ${up.status})`);
    await call("POST", `/v1/files/${t.fileId}/complete`);
    const rep = await call<{ id: string }>("POST", `/v1/lab/orders/${o.id}/report`, { fileId: t.fileId });
    await call("POST", `/v1/lab/reports/${rep.id}/verify`);
    await call("POST", `/v1/lab/reports/${rep.id}/release`);
    released++;
    say(`  ${o.orderNo}: report uploaded, verified and released (${tests})`);
  }
  const pending = byPatient.get(pick.id)!.filter((x) => !done(x.status) && x.status !== "cancelled").length;
  say(`Ready: ${released}, still processing: ${pending}. Sign in on /reports with ${pick.mobile}.`);
  writeFileSync(new URL("../../web-hospital/e2e/.demo-reports.json", import.meta.url), JSON.stringify({ mobile: pick.mobile, uhid: pick.uhid, name: pick.name, ready: released, processing: pending }, null, 2));
}

main()
  .catch((e) => {
    process.stderr.write(`${(e as Error).message}\n`);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
