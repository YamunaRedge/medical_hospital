"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, Radio } from "lucide-react";
import { publicApi, unwrap } from "@/lib/client-api";

type Status = { nowServing: { number: number; counter: string | null }[]; waiting: number; estimatedWaitMinutesForNext: number; updatedAt: string };
type Pos = { number: number; status: string; ahead: number; estimatedWaitMinutes: number; nowServing: number[] };

/**
 * Live queue board for one department: Server-Sent Events from the API (event "status"), with
 * a 15 s poll as the fallback. Token lookup by the number on the slip (numbers only, no names).
 */
export function QueueLive({ departments, initial }: { departments: { id: string; name: string }[]; initial?: string }) {
  const t = useTranslations("queue");
  const locale = useLocale();
  const [dept, setDept] = useState(initial ?? departments[0]?.id ?? "");
  const [st, setSt] = useState<Status | null>(null);
  const [live, setLive] = useState(false);
  const [num, setNum] = useState("");
  const [pos, setPos] = useState<Pos | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dept) return;
    setSt(null);
    setPos(null);
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    const load = () => unwrap<Status>(publicApi.GET("/v1/queue/{departmentId}/status", { params: { path: { departmentId: dept } } })).then(setSt).catch(() => undefined);
    load();
    try {
      es = new EventSource(`/v1/stream/queue/${dept}`);
      es.addEventListener("status", (e) => {
        setSt(JSON.parse((e as MessageEvent).data) as Status);
        setLive(true);
      });
      es.onerror = () => {
        setLive(false);
        es?.close();
        poll ??= setInterval(load, 15_000);
      };
    } catch {
      poll = setInterval(load, 15_000);
    }
    return () => {
      es?.close();
      if (poll) clearInterval(poll);
    };
  }, [dept]);

  const lookup = async () => {
    setErr("");
    setPos(null);
    if (!/^\d{1,4}$/.test(num)) return setErr(t("notFound"));
    setBusy(true);
    try {
      setPos(await unwrap<Pos>(publicApi.GET("/v1/queue/{departmentId}/number/{number}", { params: { path: { departmentId: dept, number: Number(num) } } })));
    } catch {
      setErr(t("notFound"));
    } finally {
      setBusy(false);
    }
  };

  const labels = t.raw("statusLabel") as Record<string, string>;
  return (
    <div className="space-y-6" data-testid="queue-live">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <label htmlFor="q-dept" className="text-small font-semibold">
            {t("department")}
          </label>
          <select id="q-dept" value={dept} onChange={(e) => setDept(e.target.value)} className="h-12 w-72 max-w-full rounded-base border border-line bg-white px-3 text-body">
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <p className={`inline-flex h-9 items-center gap-2 rounded-full px-3 text-small font-semibold ${live ? "bg-whatsapp/10 text-whatsapp" : "bg-soft text-muted-foreground"}`} role="status">
          <Radio className="size-4" aria-hidden />
          {live ? t("live") : "…"}
        </p>
      </div>

      <dl className="grid gap-4 md:grid-cols-3">
        <div className="rounded-panel bg-navy p-6 text-white">
          <dt className="text-small text-white/80">{t("nowServing")}</dt>
          <dd className="mt-2 text-display font-bold leading-none" data-testid="now-serving">
            {st ? (st.nowServing.length ? st.nowServing.map((s) => s.number).join(", ") : "-") : <Loader2 className="size-8 animate-spin" aria-label="…" />}
          </dd>
        </div>
        <div className="rounded-panel bg-white p-6 ring-1 ring-line">
          <dt className="text-small text-muted-foreground">{t("waiting")}</dt>
          <dd className="mt-2 text-display font-bold leading-none text-navy">{st ? st.waiting : "-"}</dd>
        </div>
        <div className="rounded-panel bg-white p-6 ring-1 ring-line">
          <dt className="text-small text-muted-foreground">{t("wait")}</dt>
          <dd className="mt-2 text-h1 font-bold text-navy">{st ? t("minutes", { count: st.estimatedWaitMinutesForNext }) : "-"}</dd>
        </div>
      </dl>
      {st ? <p className="text-small text-muted-foreground">{t("updated", { time: new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", timeStyle: "short" }).format(new Date(st.updatedAt)) })}</p> : null}

      <form
        className="rounded-panel bg-white p-6 ring-1 ring-line"
        onSubmit={(e) => {
          e.preventDefault();
          void lookup();
        }}
      >
        <label htmlFor="q-num" className="text-body font-semibold">
          {t("lookup")}
        </label>
        <div className="mt-2 flex flex-wrap gap-3">
          <input id="q-num" inputMode="numeric" maxLength={4} value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ""))} className="h-12 w-40 rounded-base border border-line px-3 text-center text-h3 tracking-widest" />
          <button type="submit" disabled={busy} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base bg-navy px-5 text-body font-semibold text-white disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {t("lookupButton")}
          </button>
        </div>
        {err ? (
          <p className="mt-3 text-body font-medium text-red" role="alert">
            {err}
          </p>
        ) : null}
        {pos ? (
          <div className="mt-4 rounded-base bg-soft p-4" role="status">
            <p className="text-h3 font-bold text-navy">{labels[pos.status] ?? pos.status}</p>
            {pos.status === "waiting" ? (
              <p className="mt-1 text-body">
                {t("ahead", { count: pos.ahead })} · {t("yourWait", { count: pos.estimatedWaitMinutes })}
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="mt-4 text-small text-muted-foreground">{t("alert")}</p>
      </form>
    </div>
  );
}
