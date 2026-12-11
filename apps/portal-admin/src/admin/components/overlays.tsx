"use client";

/**
 * Overlays shared by every admin page:
 *  - DetailDrawer: right-side panel for one record (closes on Escape, keeps focus inside).
 *  - ConfirmDialog: asks before a destructive or hard-to-undo action.
 *  - notify: toast messages (sonner), one place so wording and timing stay consistent.
 */
import Dialog from "@mui/material/Dialog";
import Drawer from "@mui/material/Drawer";
import { AlertTriangle, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "./glass";

export function DetailDrawer({ open, onClose, title, subtitle, children, actions }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: "100%", sm: 460 }, borderTopLeftRadius: { sm: 26 }, borderBottomLeftRadius: { sm: 26 }, background: "#fff" } } }}
    >
      <div className="flex h-full flex-col" role="region" aria-label={title}>
        <header className="flex items-start gap-3 border-b border-line px-6 py-5">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold text-ink">{title}</h2>
            {subtitle ? <p className="mt-0.5 truncate text-sm text-muted">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex size-10 items-center justify-center rounded-full text-navy hover:bg-navy/5">
            <X className="size-5" aria-hidden />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {actions ? <footer className="flex flex-wrap justify-end gap-3 border-t border-line px-6 py-4">{actions}</footer> : null}
      </div>
    </Drawer>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel = "Confirm", destructive = true, onConfirm, onClose }: { open: boolean; title: string; body: ReactNode; confirmLabel?: string; destructive?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} aria-labelledby="confirm-title" slotProps={{ paper: { sx: { borderRadius: "26px", p: 1, maxWidth: 440 } } }}>
      <div className="p-5" data-testid="confirm-dialog">
        <div className="flex items-start gap-3">
          {destructive ? (
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#fdecee] text-red">
              <AlertTriangle className="size-5" aria-hidden />
            </span>
          ) : null}
          <div>
            <h2 id="confirm-title" className="text-lg font-bold text-ink">
              {title}
            </h2>
            <div className="mt-1 text-[15px] text-muted">{body}</div>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="tertiary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={destructive ? "primary" : "secondary"} onClick={() => void go()} disabled={busy} data-testid="confirm-ok">
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export const notify = {
  ok: (msg: string) => toast.success(msg),
  error: (msg: string) => toast.error(msg),
  info: (msg: string) => toast(msg),
};
