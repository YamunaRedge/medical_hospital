"use client";

/**
 * Users & roles (real data: GET /v1/admin/users, /v1/admin/roles). Staff accounts only (patients sign
 * in with their mobile and are not managed here). Disable/enable needs user.manage and asks first;
 * a Viewer sees the same list with no actions.
 */
import type { GridColDef } from "@mui/x-data-grid";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getJson, api, PH, unwrap, ApiError } from "../api";
import { useAuth } from "../auth";
import { DataTable } from "../components/data-table";
import { Button, HeroPanel } from "../components/glass";
import { ConfirmDialog, DetailDrawer, notify } from "../components/overlays";
import { StatusChip, type Status } from "../components/status-chip";
import { ROLE_LABELS } from "../nav";

interface User {
  id: string;
  displayName: string;
  email: string | null;
  username: string | null;
  status: "active" | "disabled";
  roles: string[];
  lockedUntil: string | null;
  lastLoginAt: string | null;
  totpEnabled: boolean;
  createdAt: string;
}
interface Role {
  key: string;
  nameEn: string;
  permissions: string[];
}

const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "Never");
const statusOf = (u: User): Status => (u.lockedUntil && new Date(u.lockedUntil) > new Date() ? "locked" : u.status);
const roleName = (k: string) => ROLE_LABELS[k] ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

async function allPages<T>(path: string, max = 500): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  do {
    const sep = path.includes("?") ? "&" : "?";
    const page: { items: T[]; nextCursor: string | null } = await getJson(`${path}${sep}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}

export function UsersPage() {
  const { me, perms } = useAuth();
  const canManage = perms.has("user.manage");
  const [rows, setRows] = useState<User[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [open, setOpen] = useState<User | null>(null);
  const [confirm, setConfirm] = useState<{ users: User[]; to: "active" | "disabled" } | null>(null);

  const load = useCallback(async () => {
    try {
      // Staff only, filtered by the API: patient accounts (names, mobiles) never reach this page.
      const [users, r] = await Promise.all([allPages<User>("/v1/admin/users?kind=staff"), getJson<{ items: Role[] }>("/v1/admin/roles")]);
      setRows(users);
      setRoles(r.items);
    } catch (x) {
      setRows([]);
      notify.error(x instanceof ApiError ? x.message : "Could not load the accounts.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (users: User[], to: "active" | "disabled") => {
    let done = 0;
    for (const u of users) {
      try {
        await unwrap(api.PATCH("/v1/admin/users/{id}", { params: { path: { id: u.id }, header: PH }, body: { status: to } }));
        done++;
      } catch (x) {
        notify.error(`${u.displayName}: ${x instanceof ApiError ? x.message : "not changed"}`);
      }
    }
    if (done) notify.ok(`${done} account${done > 1 ? "s" : ""} ${to === "disabled" ? "disabled" : "enabled"}.`);
    setOpen(null);
    await load();
  };

  const columns = useMemo<GridColDef<User>[]>(
    () => [
      {
        field: "displayName",
        headerName: "Name",
        flex: 1.4,
        minWidth: 200,
        // Search (and CSV) see the email or username too, not only the name.
        valueGetter: (_v, r) => `${r.displayName} · ${r.email ?? r.username ?? ""}`,
        renderCell: (p) => (
          <span className="flex min-w-0 flex-col justify-center leading-tight">
            <span className="truncate font-semibold text-ink">{p.row.displayName}</span>
            <span className="truncate text-[13px] text-muted">{p.row.email ?? p.row.username}</span>
          </span>
        ),
      },
      { field: "roles", headerName: "Roles", flex: 1, minWidth: 160, valueGetter: (_v, r) => r.roles.map(roleName).join(", ") },
      { field: "status", headerName: "Status", width: 130, valueGetter: (_v, r) => statusOf(r), renderCell: (p) => <StatusChip status={statusOf(p.row)} /> },
      { field: "totpEnabled", headerName: "2-step", width: 90, valueGetter: (_v, r) => (r.totpEnabled ? "On" : "Off") },
      { field: "lastLoginAt", headerName: "Last sign-in", width: 190, valueGetter: (_v, r) => r.lastLoginAt, valueFormatter: (v: string | null) => when(v) },
      ...(canManage
        ? [
            {
              field: "actions",
              headerName: "",
              width: 120,
              sortable: false,
              filterable: false,
              disableExport: true,
              renderCell: (p: { row: User }) =>
                p.row.id === me?.userId ? null : (
                  <Button
                    variant="tertiary"
                    className="!h-9"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirm({ users: [p.row], to: p.row.status === "active" ? "disabled" : "active" });
                    }}
                  >
                    {p.row.status === "active" ? "Disable" : "Enable"}
                  </Button>
                ),
            } satisfies GridColDef<User>,
          ]
        : []),
    ],
    [canManage, me?.userId],
  );

  const roleOptions = useMemo(() => roles.filter((r) => r.key !== "patient").map((r) => ({ value: r.key, label: roleName(r.key) })), [roles]);
  const openRoles = roles.filter((r) => open?.roles.includes(r.key));

  return (
    <>
      <HeroPanel eyebrow="System" title="Users & roles" accent="roles" lead="Staff accounts and what each role may do. Patients sign in with their mobile number and are not listed here." />
      <DataTable
        title="Staff accounts"
        rows={rows ?? []}
        loading={rows === null}
        columns={columns}
        searchPlaceholder="Search name, email, role"
        filters={[
          { key: "role", label: "Role", options: roleOptions },
          { key: "status", label: "Status", options: [{ value: "active", label: "Active" }, { value: "disabled", label: "Disabled" }, { value: "locked", label: "Locked" }] },
        ]}
        filterRow={(r, v) => (!v.role || r.roles.includes(v.role)) && (!v.status || statusOf(r) === v.status)}
        onRowClick={setOpen}
        bulkActions={
          canManage
            ? (sel, clear) => (
                <Button
                  variant="secondary"
                  className="!h-9"
                  onClick={() => {
                    const target = sel.filter((u) => u.id !== me?.userId && u.status === "active");
                    if (!target.length) return notify.info("Nothing to disable: the selection is your own or already disabled accounts.");
                    setConfirm({ users: target, to: "disabled" });
                    clear();
                  }}
                >
                  Disable selected
                </Button>
              )
            : undefined
        }
        csvName="staff-accounts"
        emptyText="No staff accounts yet."
      />
      <DetailDrawer
        open={!!open}
        onClose={() => setOpen(null)}
        title={open?.displayName ?? ""}
        subtitle={open?.email ?? open?.username ?? undefined}
        actions={
          canManage && open && open.id !== me?.userId ? (
            <Button variant={open.status === "active" ? "primary" : "secondary"} onClick={() => setConfirm({ users: [open], to: open.status === "active" ? "disabled" : "active" })}>
              {open.status === "active" ? "Disable account" : "Enable account"}
            </Button>
          ) : undefined
        }
      >
        {open ? (
          <dl className="grid gap-4 text-[15px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Status</dt>
              <dd>
                <StatusChip status={statusOf(open)} />
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Username</dt>
              <dd className="font-medium text-ink">{open.username ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">2-step sign-in</dt>
              <dd className="font-medium text-ink">{open.totpEnabled ? "Authenticator app" : "Not set up"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Last sign-in</dt>
              <dd className="font-medium text-ink">{when(open.lastLoginAt)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Created</dt>
              <dd className="font-medium text-ink">{when(open.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-muted">Roles and what they allow</dt>
              <dd className="mt-2 grid gap-3">
                {openRoles.map((r) => (
                  <div key={r.key} className="rounded-[18px] border border-line p-3">
                    <p className="font-semibold text-ink">{roleName(r.key)}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted">{r.permissions.length} permissions: {r.permissions.slice(0, 8).join(", ")}{r.permissions.length > 8 ? ", …" : ""}</p>
                  </div>
                ))}
              </dd>
            </div>
          </dl>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.to === "disabled" ? `Disable ${confirm.users.length === 1 ? confirm.users[0]!.displayName : `${confirm.users.length} accounts`}?` : `Enable ${confirm?.users[0]?.displayName ?? "account"}?`}
        body={confirm?.to === "disabled" ? "They are signed out everywhere and cannot sign in until an admin enables the account again." : "They can sign in again with their existing password."}
        confirmLabel={confirm?.to === "disabled" ? "Disable" : "Enable"}
        destructive={confirm?.to === "disabled"}
        onConfirm={() => (confirm?.users.length ? setStatus(confirm.users, confirm.to) : undefined)}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
