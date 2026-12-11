"use client";

/** Audit log (real data: GET /v1/admin/audit), newest first, read only; a row opens its before/after. */
import type { GridColDef } from "@mui/x-data-grid";
import { useEffect, useMemo, useState } from "react";
import { ApiError, getJson } from "../api";
import { DataTable } from "../components/data-table";
import { HeroPanel } from "../components/glass";
import { DetailDrawer, notify } from "../components/overlays";
import { ROLE_LABELS } from "../nav";

interface Entry {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: string;
}

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" }).format(new Date(iso));
const area = (action: string) => action.split(".")[0] ?? action;

export function AuditPage() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [open, setOpen] = useState<Entry | null>(null);

  useEffect(() => {
    (async () => {
      const out: Entry[] = [];
      let cursor: string | null = null;
      try {
        do {
          const page: { items: Entry[]; nextCursor: string | null } = await getJson(`/v1/admin/audit?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
          out.push(...page.items);
          cursor = page.nextCursor;
        } while (cursor && out.length < 300);
        setRows(out);
      } catch (x) {
        setRows([]);
        notify.error(x instanceof ApiError ? x.message : "Could not load the audit log.");
      }
    })();
  }, []);

  const columns = useMemo<GridColDef<Entry>[]>(
    () => [
      { field: "createdAt", headerName: "When", width: 200, valueFormatter: (v: string) => when(v) },
      { field: "action", headerName: "Action", flex: 1, minWidth: 180, renderCell: (p) => <code className="text-[13px] font-semibold text-navy">{p.row.action}</code> },
      { field: "entity", headerName: "Record", flex: 0.8, minWidth: 140 },
      { field: "actorRole", headerName: "By (role)", width: 150, valueGetter: (_v, r) => (r.actorRole ? (ROLE_LABELS[r.actorRole] ?? r.actorRole) : "System / visitor") },
      { field: "ip", headerName: "IP", width: 140 },
    ],
    [],
  );
  const areas = useMemo(() => [...new Set((rows ?? []).map((r) => area(r.action)))].sort().map((a) => ({ value: a, label: a })), [rows]);
  const entities = useMemo(() => [...new Set((rows ?? []).map((r) => r.entity))].sort().map((e) => ({ value: e, label: e })), [rows]);

  return (
    <>
      <HeroPanel eyebrow="System" title="Audit log" accent="log" lead="Every sign-in, change and refused action, newest first. Entries cannot be edited or deleted." />
      <DataTable
        title="Latest entries"
        rows={rows ?? []}
        loading={rows === null}
        columns={columns}
        searchPlaceholder="Search action, record, IP"
        filters={[
          { key: "area", label: "Area", options: areas },
          { key: "entity", label: "Record", options: entities },
        ]}
        filterRow={(r, v) => (!v.area || area(r.action) === v.area) && (!v.entity || r.entity === v.entity)}
        onRowClick={setOpen}
        csvName="audit-log"
        emptyText="No audit entries yet."
      />
      <DetailDrawer open={!!open} onClose={() => setOpen(null)} title={open?.action ?? ""} subtitle={open ? when(open.createdAt) : undefined}>
        {open ? (
          <div className="grid gap-4 text-[15px]">
            <p className="text-ink">
              <span className="text-muted">Record:</span> {open.entity}
              {open.entityId ? <code className="ml-1 text-[13px] text-muted">{open.entityId}</code> : null}
            </p>
            {(["before", "after"] as const).map((k) =>
              open[k] ? (
                <div key={k}>
                  <p className="font-semibold text-ink">{k === "before" ? "Before" : "After"}</p>
                  <pre className="mt-1 max-h-72 overflow-auto rounded-[14px] bg-[#f6f9fc] p-3 text-[12px] leading-relaxed text-ink">{JSON.stringify(open[k], null, 2)}</pre>
                </div>
              ) : null,
            )}
          </div>
        ) : null}
      </DetailDrawer>
    </>
  );
}
