"use client";

/**
 * A content list (real data: GET /v1/admin/catalog/<type>): every item with its website status and
 * whether it has changes waiting to be published. Opening a row opens its editor.
 */
import type { GridColDef } from "@mui/x-data-grid";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { DataTable } from "../components/data-table";
import { ButtonLink, HeroPanel } from "../components/glass";
import { notify } from "../components/overlays";
import { StatusChip } from "../components/status-chip";
import { ALL_ITEMS } from "../nav";
import { listAll, type ListRow } from "./catalog-api";
import { CONTENT_TYPES, type ContentKind } from "./types";

const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "Never");
const STATUS_LABEL = { published: "On the website", draft: "Not published yet", archived: "Hidden" } as const;

/** A section's page: one hero, then one table per content type (Insurance & schemes has two). */
export function ContentListPage({ kinds }: { kinds: ContentKind[] }) {
  const first = CONTENT_TYPES[kinds[0]!];
  const nav = ALL_ITEMS.find((i) => i.key === first.navKey)!;
  const { perms } = useAuth();
  const single = kinds.length === 1;
  return (
    <>
      <HeroPanel
        eyebrow="Content"
        title={nav.label}
        accent={nav.label.split(/\s+/).pop()}
        lead={nav.summary}
        actions={
          single && perms.has(first.editPermission) ? (
            <ButtonLink href={`${first.href}/new`} data-testid="content-new">
              <Plus className="size-4" aria-hidden />
              Add {first.singular}
            </ButtonLink>
          ) : undefined
        }
      />
      {kinds.map((k) => (
        <ContentTable key={k} kind={k} withAdd={!single && perms.has(CONTENT_TYPES[k].editPermission)} />
      ))}
    </>
  );
}

function ContentTable({ kind, withAdd }: { kind: ContentKind; withAdd: boolean }) {
  const ct = CONTENT_TYPES[kind];
  const router = useRouter();
  const [rows, setRows] = useState<ListRow[] | null>(null);

  useEffect(() => {
    let live = true;
    listAll(ct.type)
      .then((r) => live && setRows(r.sort((a, b) => a.title.localeCompare(b.title))))
      .catch((x) => {
        if (!live) return;
        setRows([]);
        notify.error(x instanceof ApiError ? x.message : `Could not load the ${ct.plural}.`);
      });
    return () => {
      live = false;
    };
  }, [ct]);

  const columns = useMemo<GridColDef<ListRow>[]>(
    () => [
      {
        field: "title",
        headerName: "Name",
        flex: 1.6,
        minWidth: 220,
        renderCell: (p) => (
          // A real link, so keyboard and screen-reader users can open the item too.
          <Link href={`${ct.href}/${p.row.id}`} className="truncate font-semibold text-ink hover:underline" onClick={(e) => e.stopPropagation()}>
            {p.row.title}
          </Link>
        ),
      },
      {
        field: "status",
        headerName: "Publication Status",
        width: 170,
        valueGetter: (_v, r) => STATUS_LABEL[r.status],
        renderCell: (p) => <StatusChip status={p.row.status} label={STATUS_LABEL[p.row.status]} />,
      },
      {
        field: "website",
        headerName: "Website",
        width: 150,
        valueGetter: (_v, r) => r.website ?? "Hospital Website",
      },
      {
        field: "placement",
        headerName: "Placement",
        width: 220,
        valueGetter: (_v, r) => r.placement ?? "Hospital Homepage",
      },
      {
        field: "hasDraft",
        headerName: "Changes",
        width: 200,
        valueGetter: (_v, r) => (r.hasDraft ? "Unpublished changes" : ""),
        renderCell: (p) => (p.row.hasDraft ? <StatusChip status="changes" /> : null),
      },
      { field: "updatedAt", headerName: "Last change", width: 190, valueFormatter: (v: string) => when(v) },
    ],
    [ct.href],
  );

  return (
    <DataTable
      title={`All ${ct.plural}`}
      rows={rows ?? []}
      loading={rows === null}
      columns={columns}
      searchPlaceholder={`Search ${ct.plural}`}
      filters={[
        { key: "status", label: "Website", options: (Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]).map((k) => ({ value: k, label: STATUS_LABEL[k] })) },
        { key: "changes", label: "Changes", options: [{ value: "yes", label: "Unpublished changes" }, { value: "no", label: "No changes" }] },
      ]}
      filterRow={(r, v) => (!v.status || r.status === v.status) && (!v.changes || (v.changes === "yes") === r.hasDraft)}
      onRowClick={(r) => router.push(`${ct.href}/${r.id}`)}
      toolbarExtra={
        withAdd ? (
          <ButtonLink href={`${ct.href}/new`} variant="secondary" className="!h-10" data-testid={`content-new-${ct.type}`}>
            <Plus className="size-4" aria-hidden />
            Add {ct.singular}
          </ButtonLink>
        ) : undefined
      }
      csvName={ct.plural}
      emptyText={`No ${ct.plural} yet.`}
    />
  );
}