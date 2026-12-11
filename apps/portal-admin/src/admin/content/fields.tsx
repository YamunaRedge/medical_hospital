"use client";

/**
 * Content form fields, driven by a field list per content type (content/types.ts). Values are kept
 * in the API's own shape (xxxTe / xxxEn pairs, paise, ids), so what is saved is exactly what the
 * shared contract (@nmh/contracts) validates. Telugu inputs use lang="te" and Noto Sans Telugu.
 */
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Field, SelectInput, TextArea, TextInput } from "../components/form";
import { Button } from "../components/glass";
import { ImageUpload } from "../components/image-upload";
import { notify } from "../components/overlays";
import { uploadBannerImages, uploadMedia, type Data, type MediaRow, type VersionedType } from "./catalog-api";

export type Option = { value: string; label: string };

export type FieldSpec =
  | { kind: "pair"; base: string; label: string; required?: boolean; multiline?: boolean; rows?: number; hint?: string }
  | { kind: "text"; key: string; label: string; required?: boolean; hint?: string; inputMode?: "tel" | "text" }
  | { kind: "slug"; key: string; from: string; label: string; hint?: string }
  | { kind: "number"; key: string; label: string; min?: number; max?: number; hint?: string; optional?: boolean }
  | { kind: "money"; key: string; label: string; hint?: string; optional?: boolean }
  | { kind: "datetime"; key: string; label: string; hint?: string }
  | { kind: "cta"; key: string; label: string; hint?: string }
  | { kind: "items"; key: string; label: string; hint?: string }
  | { kind: "select"; key: string; label: string; options: Option[]; hint?: string }
  | { kind: "ref"; key: string; label: string; source: VersionedType; within?: string; required?: boolean; hint?: string; placeholder?: string }
  | { kind: "refs"; key: string; label: string; source: VersionedType; hint?: string }
  | { kind: "checks"; key: string; label: string; options: Option[]; hint?: string }
  | { kind: "bool"; key: string; label: string; hint?: string }
  | { kind: "image"; key: string; label: string; aspect: number; hint?: string; category?: string }
  | { kind: "list"; key: string; label: string; itemLabel: string; withYear?: boolean; hint?: string };

export interface FieldCtx {
  values: Data;
  set: (key: string, v: unknown) => void;
  errors: Record<string, string>;
  readOnly: boolean;
  canEditPrice: boolean;
  refs: Partial<Record<VersionedType, Option[]>>;
  media: Map<string, MediaRow>;
  addMedia: (m: MediaRow) => void;
}

/** The keys a field writes (for error lookup and the "what changes" list). */
export function keysOf(f: FieldSpec): string[] {
  return f.kind === "pair" ? [`${f.base}Te`, `${f.base}En`] : [f.key];
}

const str = (v: unknown) => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const teFont = { fontFamily: "var(--font-telugu)" } as const;

/** "Dr. Anil Kumar" -> "dr-anil-kumar" (the website address of the page). */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export function FieldView({ f, ctx }: { f: FieldSpec; ctx: FieldCtx }) {
  const uid = useId().replace(/:/g, "");
  const id = `f-${uid}`;
  const { values, set, errors, readOnly } = ctx;

  switch (f.kind) {
    case "pair": {
      const te = `${f.base}Te`;
      const en = `${f.base}En`;
      const Input = f.multiline ? TextArea : TextInput;
      const extra = f.multiline ? { rows: f.rows ?? 4 } : {};
      return (
        <fieldset className="grid gap-3 rounded-[18px] border border-line p-4" data-field={f.base}>
          <legend className="px-1 text-sm font-bold text-ink">
            {f.label}
            {f.required ? <span className="text-red"> *</span> : null}
          </legend>
          {f.hint ? <p className="-mt-1 text-[13px] text-muted">{f.hint}</p> : null}
          <div className="grid gap-3 md:grid-cols-2">
            <Field id={`${id}-te`} label={`${f.label} (Telugu)`} error={errors[te]}>
              <Input id={`${id}-te`} lang="te" style={teFont} value={str(values[te])} onChange={(e) => set(te, e.target.value)} readOnly={readOnly} error={errors[te]} data-key={te} {...extra} />
            </Field>
            <Field id={`${id}-en`} label={`${f.label} (English)`} error={errors[en]}>
              <Input id={`${id}-en`} lang="en" value={str(values[en])} onChange={(e) => set(en, e.target.value)} readOnly={readOnly} error={errors[en]} data-key={en} {...extra} />
            </Field>
          </div>
        </fieldset>
      );
    }
    case "text":
      return (
        <Field id={id} label={f.label} hint={f.hint} error={errors[f.key]} required={f.required}>
          <TextInput id={id} value={str(values[f.key])} inputMode={f.inputMode} onChange={(e) => set(f.key, e.target.value)} readOnly={readOnly} error={errors[f.key]} hint={f.hint} data-key={f.key} />
        </Field>
      );
    case "slug":
      return <SlugField id={id} f={f} ctx={ctx} />;
    case "number":
      return (
        <Field id={id} label={f.label} hint={f.hint} error={errors[f.key]}>
          <TextInput
            id={id}
            type="number"
            inputMode="numeric"
            min={f.min}
            max={f.max}
            value={str(values[f.key])}
            onChange={(e) => set(f.key, e.target.value === "" ? (f.optional ? null : 0) : Number(e.target.value))}
            readOnly={readOnly}
            error={errors[f.key]}
            hint={f.hint}
            data-key={f.key}
          />
        </Field>
      );
    case "money":
      return <MoneyField id={id} f={f} ctx={ctx} />;
    case "datetime":
      return (
        <Field id={id} label={f.label} hint={f.hint ?? "Hospital time. Leave empty for no limit."} error={errors[f.key]}>
          <TextInput
            id={id}
            type="datetime-local"
            value={typeof values[f.key] === "string" && values[f.key] ? isoToIst(String(values[f.key])) : ""}
            onChange={(e) => set(f.key, e.target.value ? istToIso(e.target.value) : null)}
            readOnly={readOnly}
            error={errors[f.key]}
            hint={f.hint ?? "Hospital time. Leave empty for no limit."}
            data-key={f.key}
          />
        </Field>
      );
    case "cta":
      return <CtaField id={id} f={f} ctx={ctx} />;
    case "items":
      return <ItemsField id={id} f={f} ctx={ctx} />;
    case "select":
      return (
        <Field id={id} label={f.label} hint={f.hint} error={errors[f.key]}>
          <SelectInput
            id={id}
            // A stored value outside the list (older data) stays visible and is kept as it is.
            options={values[f.key] && !f.options.some((o) => o.value === values[f.key]) ? [...f.options, { value: str(values[f.key]), label: str(values[f.key]) }] : f.options}
            value={str(values[f.key])} onChange={(e) => set(f.key, e.target.value)} disabled={readOnly} error={errors[f.key]} hint={f.hint} data-key={f.key} />
        </Field>
      );
    case "ref": {
      let options = ctx.refs[f.source] ?? [];
      if (f.within) {
        const allowed = new Set((values[f.within] as string[] | undefined) ?? []);
        options = options.filter((o) => allowed.has(o.value));
      }
      return (
        <Field id={id} label={f.label} hint={f.hint} error={errors[f.key]} required={f.required}>
          <SelectInput
            id={id}
            options={options}
            placeholder={f.placeholder ?? "None"}
            value={str(values[f.key])}
            onChange={(e) => set(f.key, e.target.value || null)}
            disabled={readOnly}
            error={errors[f.key]}
            hint={f.hint}
            data-key={f.key}
          />
        </Field>
      );
    }
    case "refs":
    case "checks": {
      const options = f.kind === "refs" ? (ctx.refs[f.source] ?? []) : f.options;
      const chosen = new Set((values[f.key] as string[] | undefined) ?? []);
      const toggle = (v: string) => {
        const next = new Set(chosen);
        if (next.has(v)) next.delete(v);
        else next.add(v);
        set(f.key, options.map((o) => o.value).filter((x) => next.has(x)));
      };
      return (
        <fieldset className="grid gap-2" data-key={f.key} aria-describedby={errors[f.key] ? `${id}-error` : undefined}>
          <legend className="mb-1 text-sm font-semibold text-ink">{f.label}</legend>
          {f.hint ? <p className="-mt-1 text-[13px] text-muted">{f.hint}</p> : null}
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <label key={o.value} className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[15px] ${chosen.has(o.value) ? "border-navy bg-navy/5 font-semibold text-navy" : "border-[rgba(2,63,117,.18)] bg-white text-ink"}`}>
                <input type="checkbox" className="size-4 accent-[#023f75]" checked={chosen.has(o.value)} onChange={() => toggle(o.value)} disabled={readOnly} />
                {o.label}
              </label>
            ))}
          </div>
          {errors[f.key] ? (
            <p id={`${id}-error`} className="text-[13px] font-medium text-red" role="alert">
              {errors[f.key]}
            </p>
          ) : null}
        </fieldset>
      );
    }
    case "bool":
      return (
        <label className="flex items-start gap-3 rounded-[18px] border border-line p-4" data-key={f.key}>
          <input type="checkbox" className="mt-0.5 size-5 accent-[#023f75]" checked={values[f.key] === true} onChange={(e) => set(f.key, e.target.checked)} disabled={readOnly} />
          <span>
            <span className="block text-[15px] font-semibold text-ink">{f.label}</span>
            {f.hint ? <span className="block text-[13px] text-muted">{f.hint}</span> : null}
          </span>
        </label>
      );
    case "image":
      return <ImageField id={id} f={f} ctx={ctx} />;
    case "list":
      return <ListField id={id} f={f} ctx={ctx} />;
  }
}

function SlugField({ id, f, ctx }: { id: string; f: Extract<FieldSpec, { kind: "slug" }>; ctx: FieldCtx }) {
  const value = str(ctx.values[f.key]);
  const suggestion = slugify(str(ctx.values[f.from]));
  return (
    <Field id={id} label={f.label} hint={f.hint ?? "Lower-case words joined by hyphens. Changing it changes the page's web address."} error={ctx.errors[f.key]} required>
      <div className="flex flex-wrap gap-2">
        <TextInput id={id} className="min-w-0 flex-1 basis-52" value={value} onChange={(e) => ctx.set(f.key, e.target.value.toLowerCase())} readOnly={ctx.readOnly} error={ctx.errors[f.key]} data-key={f.key} />
        {!ctx.readOnly && suggestion && suggestion !== value ? (
          <Button variant="tertiary" onClick={() => ctx.set(f.key, suggestion)}>
            Use “{suggestion}”
          </Button>
        ) : null}
      </div>
    </Field>
  );
}

function MoneyField({ id, f, ctx }: { id: string; f: Extract<FieldSpec, { kind: "money" }>; ctx: FieldCtx }) {
  const paise = typeof ctx.values[f.key] === "number" ? (ctx.values[f.key] as number) : null;
  const [text, setText] = useState(paise === null ? "" : String(paise / 100));
  // Follow outside changes (load, discard) without fighting the user's typing.
  useEffect(() => {
    setText((t) => (Math.round(Number(t) * 100) === paise ? t : paise === null ? "" : String(paise / 100)));
  }, [paise]);
  const locked = ctx.readOnly || !ctx.canEditPrice;
  const hint = !ctx.canEditPrice && !ctx.readOnly ? "Only staff with price permission can change this." : (f.hint ?? "In rupees.");
  return (
    <Field id={id} label={f.label} hint={hint} error={ctx.errors[f.key]}>
      <div className="relative">
        <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-muted">
          ₹
        </span>
        <TextInput
          id={id}
          className="pl-8"
          inputMode="decimal"
          value={text}
          readOnly={locked}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d.]/g, "");
            setText(t);
            ctx.set(f.key, t === "" ? (f.optional ? null : 0) : Math.round(Number(t) * 100));
          }}
          error={ctx.errors[f.key]}
          hint={hint}
          data-key={f.key}
        />
      </div>
    </Field>
  );
}

function ImageField({ id, f, ctx }: { id: string; f: Extract<FieldSpec, { kind: "image" }>; ctx: FieldCtx }) {
  const mediaId = (ctx.values[f.key] as string | null | undefined) ?? null;
  const current = mediaId ? ctx.media.get(mediaId) : undefined;
  const [picked, setPicked] = useState<{ blob: Blob; previewUrl: string } | null>(null);
  const [alt, setAlt] = useState({ te: "", en: "" });
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(0);
  const [multipleFiles, setMultipleFiles] = useState<File[]>([]);

  const upload = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const placement = f.category === "posters" ? String(ctx.values.placement ?? "popup.poster") : "homepage";
      const title = String(ctx.values.titleEn ?? ctx.values.nameEn ?? "").trim();
      const defaultAlt = title || "Website image";
      const m = await uploadMedia(picked.blob, {
        te: alt.te.trim() || defaultAlt,
        en: alt.en.trim() || defaultAlt,
      }, f.category, placement);
      ctx.addMedia(m);
      ctx.set(f.key, m.id);
      setPicked(null);
      setAlt({ te: "", en: "" });
      setKey((k) => k + 1);
      notify.ok("Photo uploaded. Save the draft to keep it.");
    } catch (x) {
      notify.error(x instanceof Error ? x.message : "The photo could not be uploaded.");
    } finally {
      setBusy(false);
    }
  };

  const uploadMultiple = async () => {
    if (!multipleFiles.length) return;
    setBusy(true);
    try {
      const title = String(ctx.values.titleEn ?? ctx.values.nameEn ?? "").trim();
      const defaultAlt = title || "Website image";
      await uploadBannerImages(multipleFiles, {
        placement: String(ctx.values.placement ?? "popup.poster"),
        titleTe: String(ctx.values.titleTe ?? "").trim(),
        titleEn: String(ctx.values.titleEn ?? "").trim(),
        altTe: alt.te.trim() || defaultAlt,
        altEn: alt.en.trim() || defaultAlt,
        sortOrder: typeof ctx.values.sortOrder === "number" ? ctx.values.sortOrder : 0,
        published: false,
        intervalMs: 5000,
        transitionMs: 1400,
      });
      setMultipleFiles([]);
      setAlt({ te: "", en: "" });
      notify.ok("Photos uploaded as drafts. Publish the banner records you want on the website.");
    } catch (x) {
      notify.error(x instanceof Error ? x.message : "The photos could not be uploaded.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3 rounded-[18px] border border-line p-4" data-key={f.key}>
      <p className="text-sm font-bold text-ink">{f.label}</p>
      {mediaId ? (
        <div className="flex flex-wrap items-center gap-4">
          <div className="h-28 overflow-hidden rounded-[14px] bg-[#f6f9fc]" style={{ aspectRatio: String(f.aspect) }}>
            {/* A storage URL picked at run time, so a plain img. */}
            {current?.url ? <img src={current.url} alt={current.altEn} className="size-full object-cover" data-testid="current-photo" /> : <span className="flex size-full items-center justify-center px-2 text-center text-[13px] text-muted">Photo not available</span>}
          </div>
          <div className="min-w-0 flex-1 text-[13px] text-muted">
            {current ? (
              <>
                <p lang="te" style={teFont}>
                  {current.altTe}
                </p>
                <p>{current.altEn}</p>
              </>
            ) : null}
            {!ctx.readOnly ? (
              <Button variant="tertiary" className="!px-0" onClick={() => ctx.set(f.key, null)}>
                <Trash2 className="size-4" aria-hidden />
                Remove photo
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-[13px] text-muted">No photo yet.</p>
      )}
      {!ctx.readOnly ? (
        <>
          {f.category === "posters" ? (
            <div className="grid gap-3 rounded-[14px] border border-line p-3" data-testid="multi-image-upload">
              <p className="text-sm font-semibold text-ink">Upload multiple images</p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => setMultipleFiles(Array.from(e.target.files ?? []))}
                className="block w-full text-[13px]"
              />
              {multipleFiles.length ? <p className="text-[13px] text-muted">{multipleFiles.length} image(s) selected</p> : null}
              <div className="grid gap-3 md:grid-cols-2">
                <Field id={`${id}-multi-alt-te`} label="What the photos show (Telugu)">
                  <TextInput id={`${id}-multi-alt-te`} lang="te" style={teFont} value={alt.te} onChange={(e) => setAlt((a) => ({ ...a, te: e.target.value }))} maxLength={300} />
                </Field>
                <Field id={`${id}-multi-alt-en`} label="What the photos show (English)">
                  <TextInput id={`${id}-multi-alt-en`} value={alt.en} onChange={(e) => setAlt((a) => ({ ...a, en: e.target.value }))} maxLength={300} />
                </Field>
              </div>
              <div>
                <Button variant="secondary" onClick={() => void uploadMultiple()} disabled={busy || !multipleFiles.length} data-testid="upload-multiple-images">
                  {busy ? "Uploading…" : "Upload multiple photos"}
                </Button>
              </div>
            </div>
          ) : null}
          <ImageUpload key={key} id={`${id}-file`} label={mediaId ? "Replace with a new photo" : "Add a photo"} aspect={f.aspect} onChange={setPicked} hint={f.hint} />
          {picked ? (
            <div className="grid gap-3 md:grid-cols-2">
              <Field id={`${id}-alt-te`} label="What the photo shows (Telugu)">
                <TextInput id={`${id}-alt-te`} lang="te" style={teFont} value={alt.te} onChange={(e) => setAlt((a) => ({ ...a, te: e.target.value }))} maxLength={300} />
              </Field>
              <Field id={`${id}-alt-en`} label="What the photo shows (English)">
                <TextInput id={`${id}-alt-en`} value={alt.en} onChange={(e) => setAlt((a) => ({ ...a, en: e.target.value }))} maxLength={300} />
              </Field>
              <div className="md:col-span-2">
                <Button variant="secondary" onClick={() => void upload()} disabled={busy} data-testid="upload-photo">
                  {busy ? "Uploading…" : "Upload photo"}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {ctx.errors[f.key] ? (
        <p className="text-[13px] font-medium text-red" role="alert">
          {ctx.errors[f.key]}
        </p>
      ) : null}
    </div>
  );
}

/** "2026-11-20T09:30" typed as hospital time (IST) -> ISO instant, and back. */
export const istToIso = (local: string) => {
  const d = new Date(`${local}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString(); // an impossible date (e.g. a 5-digit year) is not kept
};
export const isoToIst = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16);

/** What a poster's button does (values the website's poster pop-up understands). */
function CtaField({ id, f, ctx }: { id: string; f: Extract<FieldSpec, { kind: "cta" }>; ctx: FieldCtx }) {
  const v = str(ctx.values[f.key]);
  const fromValue = !v ? "none" : v === "book_test" ? "test" : v.startsWith("book_appointment") ? "appointment" : "link";
  // The chosen action is kept while the page address is being typed (an empty address is still "a page").
  const [picked, setPicked] = useState<string | null>(null);
  const action = picked === "link" && !v ? "link" : fromValue;
  const deptSlug = v.startsWith("book_appointment:") ? v.slice("book_appointment:".length) : "";
  const [depts, setDepts] = useState<Option[]>([]);
  useEffect(() => {
    // Department web addresses come from the public list (what the website can open).
    fetch("/v1/public/departments", { headers: { "x-nmh-portal": "portal_admin" } })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: { slug: string; nameEn: string }[] }) => setDepts(d.items.map((x) => ({ value: x.slug, label: x.nameEn }))))
      .catch(() => setDepts([]));
  }, []);
  const choose = (a: string) => {
    setPicked(a);
    ctx.set(f.key, a === "none" ? null : a === "test" ? "book_test" : a === "appointment" ? "book_appointment" : "/");
  };
  return (
    <div className="grid gap-3 md:grid-cols-2" data-key={f.key}>
      <Field id={id} label={f.label} hint={f.hint} error={ctx.errors[f.key]}>
        <SelectInput
          id={id}
          value={action}
          disabled={ctx.readOnly}
          onChange={(e) => choose(e.target.value)}
          options={[
            { value: "none", label: "No button" },
            { value: "test", label: "Book a test" },
            { value: "appointment", label: "Book an appointment" },
            { value: "link", label: "Open a page of the website" },
          ]}
        />
      </Field>
      {action === "appointment" ? (
        <Field id={`${id}-dept`} label="Department chosen for the patient">
          <SelectInput id={`${id}-dept`} value={deptSlug} disabled={ctx.readOnly} placeholder="Any department" options={deptSlug && !depts.some((d) => d.value === deptSlug) ? [...depts, { value: deptSlug, label: `${deptSlug} (not on the website)` }] : depts} onChange={(e) => ctx.set(f.key, e.target.value ? `book_appointment:${e.target.value}` : "book_appointment")} />
        </Field>
      ) : action === "link" ? (
        <Field id={`${id}-path`} label="Page address" hint="For example /packages or /departments/cardiology" error={ctx.errors[f.key]}>
          <TextInput id={`${id}-path`} value={v} readOnly={ctx.readOnly} onChange={(e) => ctx.set(f.key, e.target.value.trim())} error={ctx.errors[f.key]} />
        </Field>
      ) : null}
    </div>
  );
}

type PkgItem = { labTestId?: string | null; groupTe: string; groupEn: string; labelTe?: string | null; labelEn?: string | null; sortOrder?: number };

/** The tests in a health package: each row is a group (e.g. "Blood sugar") and an optional linked test. */
function ItemsField({ id, f, ctx }: { id: string; f: Extract<FieldSpec, { kind: "items" }>; ctx: FieldCtx }) {
  const rows = ((ctx.values[f.key] as PkgItem[] | null | undefined) ?? []).map((r) => ({ ...r }));
  const write = (next: PkgItem[]) => ctx.set(f.key, next.map((r, i) => ({ ...r, sortOrder: i })));
  const tests = ctx.refs["lab-tests"] ?? [];
  const err = Object.entries(ctx.errors).find(([k]) => k === f.key || k.startsWith(`${f.key}.`))?.[1];
  const patch = (i: number, p: Partial<PkgItem>) => write(rows.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <fieldset className="grid gap-3 rounded-[18px] border border-line p-4" data-key={f.key}>
      <legend className="px-1 text-sm font-bold text-ink">{f.label}</legend>
      {f.hint ? <p className="-mt-1 text-[13px] text-muted">{f.hint}</p> : null}
      {rows.length === 0 ? <p className="text-[13px] text-muted">No tests yet.</p> : null}
      <ol className="grid gap-4">
        {rows.map((r, i) => (
          <li key={i} className="grid gap-2 rounded-[14px] border border-line p-3 md:grid-cols-2">
            <Field id={`${id}-${i}-gte`} label={`Test ${i + 1}: group (Telugu)`}>
              <TextInput id={`${id}-${i}-gte`} lang="te" style={teFont} value={r.groupTe} readOnly={ctx.readOnly} onChange={(e) => patch(i, { groupTe: e.target.value })} />
            </Field>
            <Field id={`${id}-${i}-gen`} label={`Test ${i + 1}: group (English)`}>
              <TextInput id={`${id}-${i}-gen`} value={r.groupEn} readOnly={ctx.readOnly} onChange={(e) => patch(i, { groupEn: e.target.value })} />
            </Field>
            <Field id={`${id}-${i}-lte`} label={`Test ${i + 1}: detail (Telugu, optional)`}>
              <TextInput id={`${id}-${i}-lte`} lang="te" style={teFont} value={r.labelTe ?? ""} readOnly={ctx.readOnly} onChange={(e) => patch(i, { labelTe: e.target.value || null })} />
            </Field>
            <Field id={`${id}-${i}-len`} label={`Test ${i + 1}: detail (English, optional)`}>
              <TextInput id={`${id}-${i}-len`} value={r.labelEn ?? ""} readOnly={ctx.readOnly} onChange={(e) => patch(i, { labelEn: e.target.value || null })} />
            </Field>
            <Field id={`${id}-${i}-t`} label={`Test ${i + 1}: lab test (optional)`}>
              <SelectInput id={`${id}-${i}-t`} value={r.labTestId ?? ""} disabled={ctx.readOnly} placeholder="Not linked" options={tests} onChange={(e) => patch(i, { labTestId: e.target.value || null })} />
            </Field>
            {!ctx.readOnly ? (
              <div className="flex items-end">
                <Button variant="tertiary" aria-label={`Remove test ${i + 1}`} onClick={() => write(rows.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" aria-hidden />
                  Remove
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      {!ctx.readOnly ? (
        <div>
          <Button variant="tertiary" onClick={() => write([...rows, { labTestId: null, groupTe: "", groupEn: "", labelTe: null, labelEn: null }])}>
            <Plus className="size-4" aria-hidden />
            Add test
          </Button>
        </div>
      ) : null}
      {err ? (
        <p className="text-[13px] font-medium text-red" role="alert">
          {err}
        </p>
      ) : null}
    </fieldset>
  );
}

type Row = { te: string; en: string; year?: number | null };

function ListField({ id, f, ctx }: { id: string; f: Extract<FieldSpec, { kind: "list" }>; ctx: FieldCtx }) {
  const rows = ((ctx.values[f.key] as Row[] | null | undefined) ?? []).map((r) => ({ ...r }));
  const write = (next: Row[]) => ctx.set(f.key, next);
  const err = Object.entries(ctx.errors).find(([k]) => k === f.key || k.startsWith(`${f.key}.`))?.[1];
  return (
    <fieldset className="grid gap-3 rounded-[18px] border border-line p-4" data-key={f.key}>
      <legend className="px-1 text-sm font-bold text-ink">{f.label}</legend>
      {f.hint ? <p className="-mt-1 text-[13px] text-muted">{f.hint}</p> : null}
      {rows.length === 0 ? <p className="text-[13px] text-muted">None yet.</p> : null}
      <ol className="grid gap-3">
        {rows.map((r, i) => (
          <li key={i} className={`grid items-end gap-2 ${f.withYear ? "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_auto]" : "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"}`}>
            <Field id={`${id}-${i}-te`} label={`${f.itemLabel} ${i + 1} (Telugu)`}>
              <TextInput id={`${id}-${i}-te`} lang="te" style={teFont} value={r.te} readOnly={ctx.readOnly} onChange={(e) => write(rows.map((x, j) => (j === i ? { ...x, te: e.target.value } : x)))} />
            </Field>
            <Field id={`${id}-${i}-en`} label={`${f.itemLabel} ${i + 1} (English)`}>
              <TextInput id={`${id}-${i}-en`} value={r.en} readOnly={ctx.readOnly} onChange={(e) => write(rows.map((x, j) => (j === i ? { ...x, en: e.target.value } : x)))} />
            </Field>
            {f.withYear ? (
              <Field id={`${id}-${i}-y`} label="Year">
                <TextInput
                  id={`${id}-${i}-y`}
                  type="number"
                  inputMode="numeric"
                  value={r.year ?? ""}
                  readOnly={ctx.readOnly}
                  onChange={(e) => write(rows.map((x, j) => (j === i ? { ...x, year: e.target.value === "" ? null : Number(e.target.value) } : x)))}
                />
              </Field>
            ) : null}
            {!ctx.readOnly ? (
              <Button variant="tertiary" aria-label={`Remove ${f.itemLabel.toLowerCase()} ${i + 1}`} onClick={() => write(rows.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      {!ctx.readOnly ? (
        <div>
          <Button variant="tertiary" onClick={() => write([...rows, f.withYear ? { te: "", en: "", year: null } : { te: "", en: "" }])}>
            <Plus className="size-4" aria-hidden />
            Add {f.itemLabel.toLowerCase()}
          </Button>
        </div>
      ) : null}
      {err ? (
        <p className="text-[13px] font-medium text-red" role="alert">
          {err}
        </p>
      ) : null}
    </fieldset>
  );
}
