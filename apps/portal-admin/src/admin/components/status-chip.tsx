/**
 * One status chip set for the whole admin. Each status has words AND a colour (never colour alone),
 * and every pair keeps text contrast at 4.5:1 or better.
 */
const STYLES = {
  pending: { label: "Pending", cls: "bg-[#fff4e0] text-[#8a4b00] ring-[#f3d29a]" },
  confirmed: { label: "Confirmed", cls: "bg-[#e6f0fb] text-[#023f75] ring-[#b9d1ee]" },
  synced: { label: "Synced", cls: "bg-[#e3f5ee] text-[#0b6b45] ring-[#a9dcc4]" },
  failed: { label: "Failed", cls: "bg-[#fdecee] text-[#a10e1c] ring-[#f3b8be]" },
  cancelled: { label: "Cancelled", cls: "bg-[#eef1f5] text-[#4a5d75] ring-[#d4dbe4]" },
  published: { label: "Published", cls: "bg-[#e3f5ee] text-[#0b6b45] ring-[#a9dcc4]" },
  draft: { label: "Draft", cls: "bg-[#f1ecfb] text-[#5a3a9a] ring-[#d3c5ef]" },
  archived: { label: "Hidden", cls: "bg-[#eef1f5] text-[#4a5d75] ring-[#d4dbe4]" },
  changes: { label: "Unpublished changes", cls: "bg-[#fff4e0] text-[#8a4b00] ring-[#f3d29a]" },
  // account states (Users & roles)
  active: { label: "Active", cls: "bg-[#e3f5ee] text-[#0b6b45] ring-[#a9dcc4]" },
  disabled: { label: "Disabled", cls: "bg-[#eef1f5] text-[#4a5d75] ring-[#d4dbe4]" },
  locked: { label: "Locked", cls: "bg-[#fdecee] text-[#a10e1c] ring-[#f3b8be]" },
} as const;

export type Status = keyof typeof STYLES;
export const STATUSES = Object.keys(STYLES) as Status[];

export function StatusChip({ status, label }: { status: Status; label?: string }) {
  const s = STYLES[status];
  return (
    <span className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset ${s.cls}`} data-status={status}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label ?? s.label}
    </span>
  );
}
