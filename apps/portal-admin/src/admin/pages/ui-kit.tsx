"use client";

/**
 * UI kit: every admin building block in one place (like the public site's /design-system page), to
 * check the look and behaviour. Nothing here is saved; the sample rows are labelled as samples.
 */
import type { GridColDef } from "@mui/x-data-grid";
import { useState } from "react";
import { z } from "zod";
import { DataTable } from "../components/data-table";
import { DateField, Field, SelectInput, TextArea, TextInput, useZodForm } from "../components/form";
import { Button, GlassPanel, HeroPanel, SolidPanel } from "../components/glass";
import { ImageUpload } from "../components/image-upload";
import { ConfirmDialog, DetailDrawer, notify } from "../components/overlays";
import { RichTextEditor } from "../components/rich-text-editor";
import { STATUSES, StatusChip, type Status } from "../components/status-chip";

const Schema = z.object({
  title: z.string().trim().min(3, "Write at least 3 characters."),
  department: z.string().min(1, "Choose a department."),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  note: z.string().max(300, "Keep it under 300 characters."),
});

type Sample = { id: string; name: string; status: Status; updated: string };
const SAMPLE: Sample[] = [
  { id: "s1", name: "Sample row: home banner (UI kit only)", status: "published", updated: "2026-11-10" },
  { id: "s2", name: "Sample row: camp poster (UI kit only)", status: "draft", updated: "2026-11-12" },
  { id: "s3", name: "Sample row: HIS sync (UI kit only)", status: "failed", updated: "2026-11-14" },
];
const COLS: GridColDef<Sample>[] = [
  { field: "name", headerName: "Name", flex: 1, minWidth: 220 },
  { field: "status", headerName: "Status", width: 140, renderCell: (p) => <StatusChip status={p.row.status} /> },
  { field: "updated", headerName: "Updated", width: 130 },
];

export function UiKitPage() {
  const form = useZodForm(Schema, { title: "", department: "", startDate: "", note: "" });
  const [html, setHtml] = useState("<p>Write the page text here. <strong>Bold</strong> and lists work.</p>");
  const [confirm, setConfirm] = useState(false);
  const [drawer, setDrawer] = useState(false);

  return (
    <>
      <HeroPanel eyebrow="For checking the look" title="Admin UI kit" accent="kit" lead="Every building block of the admin panel. Nothing on this page is saved." actions={<Button onClick={() => notify.ok("This is a success message.")}>Show a toast</Button>} />

      <div className="grid gap-6 lg:grid-cols-3">
        <GlassPanel labelledBy="k-glass">
          <h2 id="k-glass" className="text-lg font-bold text-ink">
            Glass panel
          </h2>
          <p className="mt-1 text-[15px] text-muted">For summaries and navigation. Becomes solid on phones and with reduced transparency.</p>
        </GlassPanel>
        <GlassPanel labelledBy="k-click" clickable>
          <h2 id="k-click" className="text-lg font-bold text-ink">
            Clickable glass panel
          </h2>
          <p className="mt-1 text-[15px] text-muted">Lifts by 3 px on hover.</p>
        </GlassPanel>
        <SolidPanel labelledBy="k-solid">
          <h2 id="k-solid" className="text-lg font-bold text-ink">
            Solid panel
          </h2>
          <p className="mt-1 text-[15px] text-muted">For tables, forms, editors and long lists.</p>
        </SolidPanel>
      </div>

      <SolidPanel labelledBy="k-buttons">
        <h2 id="k-buttons" className="text-lg font-bold text-ink">
          Buttons and status chips
        </h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="tertiary">Tertiary</Button>
          <Button disabled>Disabled</Button>
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            Open confirm dialog
          </Button>
          <Button variant="secondary" onClick={() => setDrawer(true)}>
            Open detail drawer
          </Button>
          <Button variant="tertiary" onClick={() => notify.error("This is an error message.")}>
            Error toast
          </Button>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <StatusChip key={s} status={s} />
          ))}
        </div>
      </SolidPanel>

      <SolidPanel labelledBy="k-form">
        <h2 id="k-form" className="text-lg font-bold text-ink">
          Form with validation
        </h2>
        <form
          className="mt-4 grid gap-4 md:grid-cols-2"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (form.submit()) notify.ok("The form is valid (UI kit: nothing saved).");
          }}
          data-testid="kit-form"
        >
          <Field id="k-title" label="Title" required error={form.errors.title}>
            <TextInput id="k-title" value={form.values.title} onChange={(e) => form.set("title", e.target.value)} error={form.errors.title} />
          </Field>
          <Field id="k-dept" label="Department" required error={form.errors.department}>
            <SelectInput id="k-dept" value={form.values.department} onChange={(e) => form.set("department", e.target.value)} error={form.errors.department} placeholder="Choose…" options={[{ value: "cardiology", label: "Cardiology" }, { value: "orthopaedics", label: "Orthopaedics" }]} />
          </Field>
          <div className="grid gap-1.5">
            <DateField id="k-date" label="Start date" value={form.values.startDate} onChange={(v) => form.set("startDate", v)} error={form.errors.startDate} />
          </div>
          <Field id="k-note" label="Note" hint="Optional, up to 300 characters." error={form.errors.note}>
            <TextArea id="k-note" value={form.values.note} onChange={(e) => form.set("note", e.target.value)} error={form.errors.note} hint="Optional, up to 300 characters." />
          </Field>
          <div className="flex gap-3 md:col-span-2">
            <Button type="submit">Check the form</Button>
            <Button variant="tertiary" onClick={form.reset}>
              Reset
            </Button>
          </div>
        </form>
      </SolidPanel>

      <div className="grid gap-6 lg:grid-cols-2">
        <SolidPanel labelledBy="k-rte">
          <h2 id="k-rte" className="sr-only">
            Rich text editor
          </h2>
          <RichTextEditor id="k-body" label="Page text (rich text editor)" value={html} onChange={setHtml} />
        </SolidPanel>
        <SolidPanel labelledBy="k-img">
          <h2 id="k-img" className="sr-only">
            Image upload with crop
          </h2>
          <ImageUpload id="k-image" label="Banner image (upload and crop)" aspect={16 / 9} onChange={(img) => img && notify.info(`Cropped image ready: ${Math.round(img.blob.size / 1024)} KB (UI kit: not uploaded).`)} />
        </SolidPanel>
      </div>

      <DataTable title="Data table (sample rows)" rows={SAMPLE} columns={COLS} searchPlaceholder="Search samples" filters={[{ key: "status", label: "Status", options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }, { value: "failed", label: "Failed" }] }]} filterRow={(r, v) => !v.status || r.status === v.status} bulkActions={(sel, clear) => (
        <Button
          variant="secondary"
          className="!h-9"
          onClick={() => {
            notify.info(`${sel.length} sample rows selected (UI kit: nothing changed).`);
            clear();
          }}
        >
          Bulk action
        </Button>
      )} onRowClick={() => setDrawer(true)} csvName="ui-kit-sample" />

      <ConfirmDialog open={confirm} title="Delete this sample?" body="This is how every destructive action asks first. Nothing is deleted here." confirmLabel="Delete" onConfirm={() => void notify.ok("Confirmed (UI kit: nothing deleted).")} onClose={() => setConfirm(false)} />
      <DetailDrawer open={drawer} onClose={() => setDrawer(false)} title="Detail drawer" subtitle="One record, from the right" actions={<Button variant="secondary" onClick={() => setDrawer(false)}>Done</Button>}>
        <p className="text-[15px] text-muted">Records open here so the list stays in view. Escape or the X closes it.</p>
      </DetailDrawer>
    </>
  );
}
