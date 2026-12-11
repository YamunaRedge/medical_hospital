/**
 * Form values <-> API body: trims text, turns empty optional text into null, drops empty list rows,
 * validates with the shared contract schema and maps its messages to plain words for staff.
 */
import type { ZodIssue, ZodType } from "zod";
import type { Data } from "./catalog-api";
import { keysOf, type FieldSpec } from "./fields";

type Row = { te?: string; en?: string; year?: number | null };

export function normalize(fields: FieldSpec[], values: Data): Data {
  const out: Data = { ...values };
  for (const f of fields) {
    for (const k of keysOf(f)) {
      const v = out[k];
      if (f.kind === "pair" || f.kind === "text" || f.kind === "slug") {
        if (typeof v === "string") out[k] = v.trim() === "" ? null : v.trim();
      } else if (f.kind === "list") {
        const rows = ((v as Row[] | null | undefined) ?? [])
          .map((r) => ({ ...r, te: (r.te ?? "").trim(), en: (r.en ?? "").trim() }))
          .filter((r) => r.te || r.en || (r.year ?? null) !== null)
          .map((r) => (f.withYear ? { te: r.te, en: r.en, year: r.year ?? null } : { te: r.te, en: r.en }));
        out[k] = rows.length ? rows : null;
      } else if (f.kind === "items") {
        const t = (s: unknown) => (typeof s === "string" ? s.trim() : "");
        out[k] = ((v as Data[] | null | undefined) ?? [])
          .map((r) => ({ labTestId: (r.labTestId as string | null) || null, groupTe: t(r.groupTe), groupEn: t(r.groupEn), labelTe: t(r.labelTe) || null, labelEn: t(r.labelEn) || null }))
          .filter((r) => r.groupTe || r.groupEn || r.labelTe || r.labelEn || r.labTestId)
          .map((r, i) => ({ ...r, sortOrder: i }));
      } else if (f.kind === "cta" || f.kind === "datetime") {
        if (v === "" || v === undefined) out[k] = null;
      } else if (f.kind === "ref" || f.kind === "image") {
        if (v === "" || v === undefined) out[k] = null;
      }
    }
  }
  return out;
}

function friendly(i: ZodIssue): string {
  if (i.code === "invalid_type" && (i.received === "null" || i.received === "undefined")) return "Required";
  if (i.code === "too_small" && i.type === "string") return "Required";
  if (i.code === "too_small" && i.type === "array") return i.minimum === 1 ? "Choose at least one" : `Choose at least ${String(i.minimum)}`;
  if (i.code === "too_big" && i.type === "string") return `Too long: at most ${String(i.maximum)} characters`;
  if (i.code === "too_big" && i.type === "array") return `At most ${String(i.maximum)}`;
  if (i.code === "too_small" && i.type === "number") return `At least ${String(i.minimum)}`;
  if (i.code === "too_big" && i.type === "number") return `At most ${String(i.maximum)}`;
  if (i.code === "invalid_type" && i.expected === "number") return "Enter a number";
  if (i.code === "invalid_type" && i.expected === "integer") return "Enter a whole number";
  return i.message;
}

/** Errors keyed by field key (list rows by "key.index.te"; also reported on the list key). */
export function validate<T>(schema: ZodType<T>, data: Data): { ok: true; data: T } | { ok: false; errors: Record<string, string> } {
  const r = schema.safeParse(data);
  if (r.success) return { ok: true, data: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) {
    const key = i.path.join(".") || "_form";
    errors[key] ??= friendly(i);
    const top = String(i.path[0] ?? "_form");
    errors[top] ??= i.path.length > 1 ? `Row ${Number(i.path[1]) + 1}: ${friendly(i).toLowerCase()}` : friendly(i);
  }
  return { ok: false, errors };
}

// Id lists are sets (the API stores them sorted), so their order is not a change.
const canon = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? [...(v as string[])].sort() : (v ?? null));
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Labels of the fields that differ between two snapshots (draft vs live, or form vs saved). */
export function changedLabels(fields: FieldSpec[], a: Data | null, b: Data | null): string[] {
  if (!a || !b) return [];
  return fields.filter((f) => keysOf(f).some((k) => !same(a[k], b[k]))).map((f) => f.label);
}
