"use client";

/**
 * Content editor (real data: /v1/admin/catalog/<type>/<id>). Edits are saved as a DRAFT that the
 * public website never shows; "Publish" makes the draft live (the site's cache updates at once).
 * Every published version is kept: "Restore" re-publishes an earlier one as a new version. "Hide"
 * takes the item off the website without deleting it.
 *
 * Who can do what is the API's decision (catalog.edit / content.edit to save, content.publish to
 * publish, restore and hide, price.edit for prices); this page only hides buttons a role cannot use.
 */
import { ArrowLeft, Eye, History, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { Button, ButtonLink, HeroPanel, SolidPanel } from "../components/glass";
import { ConfirmDialog, notify } from "../components/overlays";
import { StatusChip } from "../components/status-chip";
import { archiveItem, createItem, getItem, listAll, plainList, publishItem, rollbackItem, saveDraft, updateBannerCarousel, type CatalogItem, type Data, type MediaRow, type VersionedType } from "./catalog-api";
import { FieldView, keysOf, type FieldCtx, type FieldSpec, type Option } from "./fields";
import { changedLabels, normalize, validate } from "./form-model";
import { DoctorTimetable } from "./doctor-timetable";
import { ALL_ITEMS } from "../nav";
import { CONTENT_TYPES, type ContentKind } from "./types";

const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "—");
/** Same form content: compares the form's own keys (null and missing are equal), not the whole object. */
const same = (a: Data, b: Data, fields: FieldSpec[]) => fields.flatMap(keysOf).every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));

type Confirm = { kind: "publish" } | { kind: "archive" } | { kind: "restore-live" } | { kind: "rollback"; version: number } | null;

export function ContentEditorPage({ kind, id }: { kind: ContentKind; id: string }) {
  const ct = CONTENT_TYPES[kind];
  const isNew = id === "new";
  const fields = useMemo(() => ct.sections.flatMap((s) => s.fields), [ct]);
  const router = useRouter();
  const { perms } = useAuth();
  const canEdit = perms.has(ct.editPermission);
  const canPublish = perms.has("content.publish");

  const [item, setItem] = useState<CatalogItem | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saved, setSaved] = useState<Data>(ct.defaults);
  const [values, setValues] = useState<Data>(ct.defaults);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [refs, setRefs] = useState<Partial<Record<VersionedType, Option[]>>>({});
  const [media, setMedia] = useState<Map<string, MediaRow>>(new Map());

  const adopt = useCallback(
    (it: CatalogItem) => {
      setItem(it);
      const start = { ...ct.defaults, ...(it.draft?.data ?? it.live ?? {}) };
      setSaved(start);
      setValues(start);
      setShowErrors(false);
    },
    [ct],
  );

  useEffect(() => {
    let live = true;
    if (!isNew)
      getItem(ct.type, id)
        .then((it) => live && adopt(it))
        .catch((x) => live && setLoadError(x instanceof ApiError && x.status === 404 ? `This ${ct.singular} does not exist.` : x instanceof ApiError ? x.message : `Could not load the ${ct.singular}.`));
    Promise.all(ct.refSources.map(async (s) => [s, (await listAll(s)).map((r) => ({ value: r.id, label: r.status === "published" ? r.title : `${r.title} (${r.status === "archived" ? "hidden" : "not published"})` })).sort((a, b) => a.label.localeCompare(b.label))] as const))
      .then((pairs) => live && setRefs(Object.fromEntries(pairs)))
      .catch(() => live && notify.error("Could not load the lists to choose from."));
    if (fields.some((f) => f.kind === "image"))
      plainList<MediaRow>("media")
        .then((rows) => live && setMedia(new Map(rows.map((m) => [m.id, m]))))
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ct, id, isNew, adopt, fields]);

  const body = useMemo(() => normalize(fields, values), [fields, values]);
  const check = useMemo(() => {
    const r = validate(ct.schema, body);
    const extra = ct.check?.(body) ?? {};
    if (!Object.keys(extra).length) return r;
    return { ok: false as const, errors: { ...extra, ...(r.ok ? {} : r.errors) } };
  }, [ct, body]);
  const dirty = !same(body, normalize(fields, saved), fields);
  const errors = showErrors && !check.ok ? check.errors : {};
  const errorCount = check.ok ? 0 : Object.keys(check.errors).filter((k) => !k.includes(".")).length;

  // Leaving with unsaved edits asks first (browser close / reload).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const ctx: FieldCtx = {
    values,
    set: (k, v) =>
      setValues((p) => {
        const next: Data = { ...p, [k]: v };
        // A pick limited to another field's choices (main department) is cleared when it leaves them.
        for (const f of fields) if (f.kind === "ref" && f.within === k && next[f.key] && !((v as string[] | null) ?? []).includes(String(next[f.key]))) next[f.key] = null;
        return next;
      }),
    errors,
    readOnly: !canEdit,
    canEditPrice: perms.has("price.edit"),
    refs,
    media,
    addMedia: (m) => setMedia((p) => new Map(p).set(m.id, m)),
  };

  const focusFirstError = (errs: Record<string, string>) => {
    const first = fields.flatMap((f) => (f.kind === "pair" ? [`${f.base}Te`, `${f.base}En`] : [f.key])).find((k) => errs[k]);
    if (!first) return;
    // The key sits on the input itself, or on a group (checkbox list, rows, photo): focus its first control.
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-key="${first}"]`);
      const target = el?.matches("input,select,textarea,button") ? el : el?.querySelector<HTMLElement>("input,select,textarea,button");
      target?.focus();
      target?.scrollIntoView({ block: "center" });
    }, 50);
  };

  const fail = (x: unknown, what: string) => notify.error(x instanceof ApiError ? (x.status === 403 ? `You do not have permission to ${what}.` : x.message) : `Could not ${what}.`);

  /** Saves the form as the draft; returns the item (or null if it could not be saved). Never navigates. */
  const save = async (): Promise<CatalogItem | null> => {
    setShowErrors(true);
    if (!check.ok) {
      notify.error(`${errorCount} field${errorCount === 1 ? "" : "s"} need${errorCount === 1 ? "s" : ""} attention.`);
      focusFirstError(check.errors);
      return null;
    }
    setBusy(true);
    try {
      const it = isNew ? await createItem(ct.type, check.data as Data) : await saveDraft(ct.type, id, check.data as Data);
      adopt(it);
      return it;
    } catch (x) {
      fail(x, "save");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    const it = await save();
    if (!it) return;
    if (kind === "banners") {
      await updateBannerCarousel({
        placement: String(values.placement ?? "popup.poster"),
        intervalMs: typeof values.carouselIntervalMs === "number" ? values.carouselIntervalMs : 5000,
        transitionMs: typeof values.carouselTransitionMs === "number" ? values.carouselTransitionMs : 1400,
        autoplay: values.carouselAutoplay !== false,
        arrows: values.carouselArrows === true,
        indicators: values.carouselIndicators === true,
      }).catch((x) => notify.error(x instanceof Error ? x.message : "Carousel settings could not be saved."));
    }
    notify.ok(isNew ? `Saved as a draft. It is not on the website until you publish it.` : "Draft saved. The website is unchanged until you publish.");
    if (isNew) router.replace(`${ct.href}/${it.id}`);
  };

  const run = async (what: string, fn: () => Promise<CatalogItem>, ok: string) => {
    setBusy(true);
    try {
      adopt(await fn());
      notify.ok(ok);
    } catch (x) {
      fail(x, what);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const onPublish = async () => {
    // Close the dialog first, so a validation error can move focus to the field.
    setConfirm(null);
    const blocked = ct.publishBlock?.(normalize(fields, values));
    if (blocked) return void notify.error(blocked);
    let it = item;
    if (dirty || !it) {
      if (!canEdit) return;
      it = await save();
      if (!it) return;
    }
    const target = it;
    if (kind === "banners") {
      await updateBannerCarousel({
        placement: String(values.placement ?? "popup.poster"),
        intervalMs: typeof values.carouselIntervalMs === "number" ? values.carouselIntervalMs : 5000,
        transitionMs: typeof values.carouselTransitionMs === "number" ? values.carouselTransitionMs : 1400,
        autoplay: values.carouselAutoplay !== false,
        arrows: values.carouselArrows === true,
        indicators: values.carouselIndicators === true,
      }).catch((x) => notify.error(x instanceof Error ? x.message : "Carousel settings could not be saved."));
    }
    await run("publish", () => publishItem(ct.type, target.id), "Published. The website shows it now.");
    // A new item moves to its own address only after it is published (no reload racing the publish).
    if (isNew) router.replace(`${ct.href}/${target.id}`);
  };

  if (loadError)
    return (
      <SolidPanel>
        <p className="text-[15px] text-ink" role="alert">
          {loadError}
        </p>
        <ButtonLink href={ct.href} variant="tertiary" className="mt-3">
          <ArrowLeft className="size-4" aria-hidden />
          Back to all {ct.plural}
        </ButtonLink>
      </SolidPanel>
    );

  const loading = !isNew && !item;
  const name = String(values.nameEn ?? values.titleEn ?? values.questionEn ?? "").trim() || (isNew ? `New ${ct.singular}` : "");
  const listHref = ALL_ITEMS.find((i) => i.key === ct.navKey)?.href ?? ct.href;
  const live = item?.live ?? null;
  const draft = item?.draft ?? null;
  const pending = draft && live ? changedLabels(fields, draft.data, live) : [];
  const hasDraft = !!draft || dirty;
  const history = (item?.versions ?? []).filter((v) => v.status !== "draft");
  const current = history.find((v) => v.status === "published");

  return (
    <>
      <HeroPanel
        eyebrow={`Content · ${ct.plural[0]!.toUpperCase()}${ct.plural.slice(1)}`}
        title={loading ? "Loading…" : name}
        lead={
          <div className="flex flex-wrap items-center gap-2">
            {item ? <StatusChip status={item.status} label={item.status === "published" ? "On the website" : item.status === "archived" ? "Hidden" : "Not published yet"} /> : <StatusChip status="draft" label="New" />}
            {draft ? <StatusChip status="changes" /> : null}
          </div>
        }
        actions={
          <ButtonLink href={listHref} variant="tertiary" className="!text-white hover:!bg-white/10">
            <ArrowLeft className="size-4" aria-hidden />
            All {ct.plural}
          </ButtonLink>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 grid min-w-0 gap-6 lg:order-1">
          {!canEdit ? (
            <SolidPanel>
              <p className="flex items-center gap-2 text-[15px] text-muted">
                <Eye className="size-4" aria-hidden />
                {isNew ? `Your role cannot add ${ct.plural}.` : `You can view this ${ct.singular}; your role cannot change it.`}
              </p>
            </SolidPanel>
          ) : null}
          {ct.sections.map((s, i) => (
            <SolidPanel key={s.title} labelledBy={`sec-${i}`}>
              <h2 id={`sec-${i}`} className="text-lg font-bold text-ink">
                {s.title}
              </h2>
              {s.hint ? <p className="mt-1 text-[13px] text-muted">{s.hint}</p> : null}
              <div className="mt-4 grid gap-4">{loading ? <div className="h-24 animate-pulse rounded-[18px] bg-[#eef3f8]" /> : s.fields.map((f) => <FieldView key={f.kind === "pair" ? f.base : f.key} f={f} ctx={ctx} />)}</div>
            </SolidPanel>
          ))}
          {kind === "doctors" && item ? <DoctorTimetable doctorId={item.id} departments={refs.departments && refs.departments.filter((o) => ((item.live?.departmentIds ?? item.draft?.data.departmentIds ?? []) as string[]).includes(o.value))} readOnly={!canEdit} /> : null}
        </div>

        <aside className="order-1 grid gap-6 lg:sticky lg:top-24 lg:order-2" aria-label="Publishing">
          <SolidPanel labelledBy="pub-h">
            <h2 id="pub-h" className="text-lg font-bold text-ink">
              Publishing
            </h2>
            <div className="mt-3 grid gap-2 text-[15px] text-ink" data-testid="publish-state">
              {isNew || !live ? <p>Not on the website yet. Save it as a draft, then publish.</p> : item?.status === "archived" ? <p>Hidden from the website.</p> : <p>On the website since {when(item?.publishedAt ?? null)}.</p>}
              {dirty ? <p className="font-semibold text-[#8a4b00]">You have unsaved edits.</p> : null}
              {pending.length ? (
                <div>
                  <p className="font-semibold">Waiting to publish:</p>
                  <ul className="mt-1 list-disc pl-5 text-muted" data-testid="pending-changes">
                    {pending.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              ) : draft && !dirty && live ? (
                <p className="text-muted">The saved draft matches the website.</p>
              ) : null}
            </div>
            {showErrors && errorCount ? (
              <p className="mt-3 text-[13px] font-medium text-red" role="alert">
                {errorCount} field{errorCount === 1 ? "" : "s"} need{errorCount === 1 ? "s" : ""} attention.
              </p>
            ) : null}
            <div className="mt-4 grid gap-2">
              {canEdit ? (
                <Button variant="secondary" onClick={() => void onSave()} disabled={busy || loading || (!dirty && !isNew)} data-testid="save-draft">
                  <Save className="size-4" aria-hidden />
                  Save draft
                </Button>
              ) : null}
              {canPublish ? (
                <Button onClick={() => setConfirm({ kind: "publish" })} disabled={busy || loading || !hasDraft || (dirty && !canEdit)} data-testid="publish">
                  <Send className="size-4" aria-hidden />
                  {dirty ? "Save and publish" : "Publish"}
                </Button>
              ) : null}
              {canEdit && dirty && !isNew ? (
                <Button variant="tertiary" onClick={() => setValues(saved)} disabled={busy}>
                  Undo unsaved edits
                </Button>
              ) : null}
              {canPublish && item && live && item.status === "published" ? (
                <Button variant="tertiary" onClick={() => setConfirm({ kind: "archive" })} disabled={busy} data-testid="archive">
                  Hide from website
                </Button>
              ) : null}
              {canPublish && canEdit && item && live && item.status === "archived" && !draft && !dirty ? (
                <Button variant="tertiary" onClick={() => setConfirm({ kind: "restore-live" })} disabled={busy}>
                  Show on website again
                </Button>
              ) : null}
            </div>
            {!canPublish && canEdit ? <p className="mt-3 text-[13px] text-muted">Publishing needs a publisher. Your saved draft waits for them.</p> : null}
          </SolidPanel>

          {history.length ? (
            <SolidPanel labelledBy="hist-h">
              <h2 id="hist-h" className="flex items-center gap-2 text-lg font-bold text-ink">
                <History className="size-5" aria-hidden />
                Versions
              </h2>
              <ol className="mt-3 grid gap-2" data-testid="versions">
                {history.map((v) => (
                  <li key={v.version} className="flex items-center justify-between gap-3 rounded-[14px] border border-line px-3 py-2">
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-ink">Version {v.version}</span>
                      <span className="block text-[13px] text-muted">{when(v.publishedAt ?? v.createdAt)}</span>
                    </span>
                    {v.status === "published" && item?.status !== "archived" ? (
                      <StatusChip status="published" label="Live" />
                    ) : canPublish && v.version !== current?.version ? (
                      <Button variant="tertiary" className="!h-9" onClick={() => setConfirm({ kind: "rollback", version: v.version })} disabled={busy}>
                        Restore
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ol>
            </SolidPanel>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={confirm?.kind === "publish"}
        title={`Publish ${name}?`}
        body={
          !live
            ? `It appears on the website at once, in Telugu and English.`
            : dirty
              ? "Your edits are saved and the website shows them at once."
              : pending.length
                ? `The website shows these changes at once: ${pending.join(", ")}.`
                : "The website shows the saved draft at once."
        }
        confirmLabel="Publish"
        destructive={false}
        onConfirm={onPublish}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm?.kind === "archive"}
        title={`Hide ${name} from the website?`}
        body={`Its page and listings disappear from the website. Nothing is deleted; you can show it again later.${draft ? " Publishing the waiting draft later also shows it again." : ""}`}
        confirmLabel="Hide"
        onConfirm={() => run("hide it", () => archiveItem(ct.type, id), "Hidden from the website.")}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm?.kind === "restore-live"}
        title={`Show ${name} on the website again?`}
        body="The last published version goes back on the website."
        confirmLabel="Show again"
        destructive={false}
        onConfirm={() => run("show it again", async () => (await saveDraft(ct.type, id, live!), publishItem(ct.type, id)), "On the website again.")}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm?.kind === "rollback"}
        title={`Restore version ${confirm?.kind === "rollback" ? confirm.version : ""}?`}
        body={`${item?.status === "archived" ? "This also puts it back on the website. " : ""}The website goes back to that version at once. It is saved as a new version, so nothing in the history is lost.`}
        confirmLabel="Restore"
        destructive={false}
        onConfirm={() => (confirm?.kind === "rollback" ? run("restore that version", () => rollbackItem(ct.type, id, confirm.version), `Version ${confirm.version} is live again.`) : undefined)}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
