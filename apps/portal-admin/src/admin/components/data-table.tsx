"use client";

/**
 * DataTable: MUI DataGrid on a SolidPanel (dense data never sits on glass), styled by the glass
 * tokens (theme.ts). Search, filters, sort, pagination, row actions, bulk select with a bulk-action
 * bar, CSV export, an empty state and a skeleton while loading.
 */
import { DataGrid, useGridApiRef, type GridColDef, type GridRowSelectionModel, type GridValidRowModel } from "@mui/x-data-grid";
import { Download, Inbox, Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button, SolidPanel } from "./glass";

export interface FilterDef {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

export interface DataTableProps<R extends GridValidRowModel> {
  title: string;
  rows: R[];
  columns: GridColDef<R>[];
  loading?: boolean;
  getRowId?: (r: R) => string;
  searchPlaceholder?: string;
  filters?: FilterDef[];
  /** Applies the chosen filter values to a row. */
  filterRow?: (row: R, values: Record<string, string>) => boolean;
  onRowClick?: (row: R) => void;
  /** Shown when one or more rows are ticked. */
  bulkActions?: (selected: R[], clear: () => void) => ReactNode;
  csvName?: string;
  emptyText?: string;
  toolbarExtra?: ReactNode;
}

export function DataTable<R extends GridValidRowModel>({ title, rows, columns, loading, getRowId, searchPlaceholder = "Search", filters = [], filterRow, onRowClick, bulkActions, csvName, emptyText = "Nothing here yet.", toolbarExtra }: DataTableProps<R>) {
  const apiRef = useGridApiRef();
  const [q, setQ] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<GridRowSelectionModel>({ type: "include", ids: new Set() });

  const shown = useMemo(() => (filterRow && Object.values(values).some(Boolean) ? rows.filter((r) => filterRow(r, values)) : rows), [rows, values, filterRow]);
  const idOf = (r: R) => (getRowId ? getRowId(r) : String((r as unknown as { id: unknown }).id));
  const selected = shown.filter((r) => selection.ids.has(idOf(r)));
  const clear = () => setSelection({ type: "include", ids: new Set() });
  const headId = `dt-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <SolidPanel className="!p-0" labelledBy={headId}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <h2 id={headId} className="mr-auto text-lg font-bold text-ink">
          {title}
        </h2>
        <label className="relative flex min-w-0 flex-1 basis-56 sm:max-w-72">
          <span className="sr-only">{searchPlaceholder}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="h-10 w-full rounded-full border border-[rgba(2,63,117,.18)] bg-white pl-9 pr-3 text-[15px] text-ink placeholder:text-muted" data-testid="table-search" />
        </label>
        {filters.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-sm text-muted">
            <span className="sr-only">{f.label}</span>
            <select value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} className="h-10 rounded-full border border-[rgba(2,63,117,.18)] bg-white px-3 text-[15px] text-ink">
              <option value="">{f.label}: all</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {toolbarExtra}
        <Button variant="tertiary" onClick={() => apiRef.current?.exportDataAsCsv({ fileName: csvName ?? title.toLowerCase().replace(/\W+/g, "-"), utf8WithBom: true })} aria-label={`Export ${title} as CSV`}>
          <Download className="size-4" aria-hidden />
          CSV
        </Button>
      </div>
      {selected.length && bulkActions ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-[#f6f9fc] px-5 py-3" role="region" aria-label="Bulk actions" data-testid="bulk-bar">
          <span className="text-sm font-semibold text-ink">{selected.length} selected</span>
          {bulkActions(selected, clear)}
          <Button variant="tertiary" onClick={clear}>
            Clear
          </Button>
        </div>
      ) : null}
      <div className="w-full">
        <DataGrid
          apiRef={apiRef}
          rows={shown}
          columns={columns}
          getRowId={getRowId}
          loading={loading}
          autoHeight
          checkboxSelection={!!bulkActions}
          disableRowSelectionOnClick
          rowSelectionModel={selection}
          onRowSelectionModelChange={setSelection}
          filterModel={{ items: [], quickFilterValues: q.trim() ? q.trim().split(/\s+/) : [] }}
          pageSizeOptions={[10, 25, 50]}
          initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
          onRowClick={onRowClick ? (p) => onRowClick(p.row as R) : undefined}
          rowHeight={56}
          slots={{ noRowsOverlay: () => <Empty text={emptyText} />, noResultsOverlay: () => <Empty text="No rows match your search or filters." /> }}
          slotProps={{ loadingOverlay: { variant: "skeleton", noRowsVariant: "skeleton" } }}
          sx={{ "& .MuiDataGrid-row": { cursor: onRowClick ? "pointer" : "default" }, minHeight: 280 }}
        />
      </div>
    </SolidPanel>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center text-muted" data-testid="table-empty">
      <Inbox className="size-8" aria-hidden />
      <p className="text-[15px]">{text}</p>
    </div>
  );
}
