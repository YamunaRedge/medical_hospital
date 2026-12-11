"use client";

/**
 * Ctrl+K (Cmd+K on Mac) command palette: jump to any page the user may open, or to a record found by
 * the API's search (doctors, departments, tests, FAQs), which opens its content section.
 * Keyboard: type, Arrow up/down, Enter; Escape closes.
 */
import Dialog from "@mui/material/Dialog";
import { useRouter } from "next/navigation";
import { CornerDownLeft, FileSearch, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { NavItem } from "../nav";
import { getJson } from "../api";

interface Hit {
  type: "department" | "doctor" | "service" | "labtest" | "faq";
  id: string;
  slug: string | null;
  titleEn: string;
}

/** Which content section opens each kind of record (records of other kinds are not listed). */
const RECORD_SECTION: Partial<Record<Hit["type"], { key: string; href: string; label: string }>> = {
  doctor: { key: "doctors", href: "/content/doctors", label: "Doctor" },
  department: { key: "departments", href: "/content/departments", label: "Department" },
  labtest: { key: "packages", href: "/content/packages", label: "Test" },
  faq: { key: "faqs", href: "/content/faqs", label: "FAQ" },
};

type Row = { id: string; label: string; hint: string; href: string; kind: "page" | "record" };

export function CommandPalette({ open, onClose, pages }: { open: boolean; onClose: () => void; pages: NavItem[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setHits([]);
    setActive(0);
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setHits([]);
    let alive = true;
    const t = setTimeout(() => {
      getJson<{ hits: Hit[] }>(`/v1/public/search?q=${encodeURIComponent(term)}&limit=8`)
        .then((r) => alive && setHits(r.hits))
        .catch(() => alive && setHits([]));
    }, 180);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const rows: Row[] = useMemo(() => {
    const term = q.trim().toLowerCase();
    const pageRows = pages.filter((p) => !term || p.label.toLowerCase().includes(term) || p.summary.toLowerCase().includes(term)).map<Row>((p) => ({ id: `page-${p.key}`, label: p.label, hint: "Page", href: p.href, kind: "page" }));
    const seeable = new Set(pages.map((p) => p.key));
    const recordRows = hits.flatMap<Row>((h) => {
      const s = RECORD_SECTION[h.type];
      if (!s || !seeable.has(s.key)) return [];
      // Doctors and departments have editors (same id as the public record); others open their section.
      const editor = h.type === "doctor" || h.type === "department" || h.type === "faq";
      return [{ id: `rec-${h.type}-${h.id}`, label: h.titleEn, hint: s.label, href: editor ? `${s.href}/${encodeURIComponent(h.id)}` : `${s.href}?focus=${encodeURIComponent(h.slug ?? h.id)}`, kind: "record" }];
    });
    return [...pageRows, ...recordRows];
  }, [q, hits, pages]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (r: Row | undefined) => {
    if (!r) return;
    onClose();
    router.push(r.href);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-label="Search and jump" slotProps={{ paper: { sx: { borderRadius: "26px", mt: { xs: 2, sm: 10 }, alignSelf: "flex-start" } } }}>
      <div data-testid="command-palette">
        <div className="flex items-center gap-3 border-b border-line px-5">
          <Search className="size-5 shrink-0 text-muted" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, rows.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(rows[active]);
              }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={rows[active] ? rows[active].id : undefined}
            aria-label="Search pages and records"
            placeholder="Jump to a page, doctor, department or FAQ…"
            className="h-16 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
            data-testid="palette-input"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-xs text-muted sm:inline">Esc</kbd>
        </div>
        <ul id="palette-list" role="listbox" ref={listRef} aria-label="Results" className="max-h-[60vh] overflow-y-auto p-2">
          {rows.length ? (
            rows.map((r, i) => (
              <li
                key={r.id}
                id={r.id}
                data-index={i}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(r)}
                className={`flex cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2.5 ${i === active ? "bg-navy text-white" : "text-ink"}`}
              >
                {r.kind === "record" ? <FileSearch className="size-4 shrink-0" aria-hidden /> : <CornerDownLeft className="size-4 shrink-0 opacity-60" aria-hidden />}
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{r.label}</span>
                <span className={`text-xs font-semibold uppercase tracking-wide ${i === active ? "text-white/80" : "text-muted"}`}>{r.hint}</span>
              </li>
            ))
          ) : (
            <li className="px-3 py-6 text-center text-[15px] text-muted">Nothing matches “{q}”.</li>
          )}
        </ul>
      </div>
    </Dialog>
  );
}
