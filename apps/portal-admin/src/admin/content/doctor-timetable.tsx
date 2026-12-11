"use client";

/**
 * A doctor's weekly OPD timetable and leave (real data: /v1/admin/catalog/schedules and /leaves).
 * These are operational, not drafts: a change reaches the website's booking slots at once. Times
 * are hospital time (Asia/Kolkata). Leave over existing bookings flags them for the front desk.
 */
import Dialog from "@mui/material/Dialog";
import { LeaveInput, ScheduleInput } from "@nmh/contracts";
import { CalendarOff, Clock, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../api";
import { Field, SelectInput, TextInput } from "../components/form";
import { Button, SolidPanel } from "../components/glass";
import { ConfirmDialog, notify } from "../components/overlays";
import { plainCreate, plainDelete, plainList, plainUpdate, type Data } from "./catalog-api";
import type { Option } from "./fields";
import { validate } from "./form-model";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const teFont = { fontFamily: "var(--font-telugu)" } as const;

interface Schedule {
  id: string;
  departmentId: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  room: string;
  floorTe: string;
  floorEn: string;
  slotMinutes: number;
  maxTokens: number;
  validFrom: string | null;
  validTo: string | null;
}
interface Leave {
  id: string;
  startsAt: string;
  endsAt: string;
  reasonTe: string | null;
  reasonEn: string | null;
}

export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const minutesOf = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h! * 60 + m! : NaN;
};
/** "2026-11-20T09:30" typed as hospital time -> ISO instant. */
export const istToIso = (local: string) => (local ? new Date(`${local}:00+05:30`).toISOString() : "");
/** ISO instant -> "2026-11-20T09:30" in hospital time (for datetime-local inputs). */
export const isoToIst = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16);
const showIst = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

type SessionForm = { id?: string; departmentId: string; weekday: string; start: string; end: string; room: string; floorTe: string; floorEn: string; slotMinutes: string; maxTokens: string };
type LeaveForm = { id?: string; start: string; end: string; reasonTe: string; reasonEn: string };

/** departments: the doctor's departments, or undefined while they load. */
export function DoctorTimetable({ doctorId, departments: deps, readOnly }: { doctorId: string; departments: Option[] | undefined; readOnly: boolean }) {
  const departments = deps ?? [];
  const [sessions, setSessions] = useState<Schedule[] | null>(null);
  const [leaves, setLeaves] = useState<Leave[] | null>(null);
  const [session, setSession] = useState<SessionForm | null>(null);
  const [leave, setLeave] = useState<LeaveForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState<{ type: "schedules" | "leaves"; id: string; what: string } | null>(null);

  const load = useCallback(async () => {
    const q = `?doctorId=${encodeURIComponent(doctorId)}`;
    try {
      const [s, l] = await Promise.all([plainList<Schedule>("schedules", q), plainList<Leave>("leaves", q)]);
      setSessions(s);
      setLeaves(l);
    } catch (x) {
      setSessions([]);
      setLeaves([]);
      notify.error(x instanceof ApiError ? x.message : "Could not load the timetable.");
    }
  }, [doctorId]);
  useEffect(() => {
    void load();
  }, [load]);

  const depName = (id: string) => departments.find((d) => d.value === id)?.label ?? "Another department";

  const openSession = (s?: Schedule) => {
    setErrors({});
    setSession(
      s
        ? { id: s.id, departmentId: s.departmentId, weekday: String(s.weekday), start: hhmm(s.startMinute), end: hhmm(s.endMinute % 1440), room: s.room, floorTe: s.floorTe, floorEn: s.floorEn, slotMinutes: String(s.slotMinutes), maxTokens: String(s.maxTokens) }
        : { departmentId: departments[0]?.value ?? "", weekday: "1", start: "09:00", end: "13:00", room: "", floorTe: "", floorEn: "", slotMinutes: "10", maxTokens: "40" },
    );
  };

  const saveSession = async () => {
    if (!session) return;
    const existing = session.id ? sessions?.find((s) => s.id === session.id) : undefined;
    const body: Data = {
      doctorId,
      departmentId: session.departmentId,
      weekday: Number(session.weekday),
      startMinute: minutesOf(session.start),
      endMinute: session.end === "00:00" ? 1440 : minutesOf(session.end), // ending at midnight
      room: session.room.trim(),
      floorTe: session.floorTe.trim(),
      floorEn: session.floorEn.trim(),
      slotMinutes: Number(session.slotMinutes),
      maxTokens: Number(session.maxTokens),
      validFrom: existing?.validFrom ?? null,
      validTo: existing?.validTo ?? null,
    };
    const v = validate(ScheduleInput, body);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true);
    try {
      if (session.id) await plainUpdate("schedules", session.id, v.data as Data);
      else await plainCreate("schedules", v.data as Data);
      notify.ok("Timetable updated. Booking slots follow it now.");
      setSession(null);
      await load();
    } catch (x) {
      notify.error(x instanceof ApiError ? (x.code === "conflict" ? "This session overlaps another session of the doctor." : x.message) : "Could not save the session.");
    } finally {
      setBusy(false);
    }
  };

  const saveLeave = async () => {
    if (!leave) return;
    const body: Data = { doctorId, startsAt: istToIso(leave.start), endsAt: istToIso(leave.end), reasonTe: leave.reasonTe.trim() || null, reasonEn: leave.reasonEn.trim() || null };
    if (!leave.start || !leave.end) return setErrors({ ...(leave.start ? {} : { startsAt: "Required" }), ...(leave.end ? {} : { endsAt: "Required" }) });
    const v = validate(LeaveInput, body);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true);
    try {
      if (leave.id) await plainUpdate("leaves", leave.id, v.data as Data);
      else await plainCreate("leaves", v.data as Data);
      notify.ok(leave.id ? "Leave updated." : "Leave added. No new bookings in that time; existing ones are flagged for the front desk to rebook.");
      setLeave(null);
      await load();
    } catch (x) {
      notify.error(x instanceof ApiError ? x.message : "Could not add the leave.");
    } finally {
      setBusy(false);
    }
  };

  const now = Date.now();
  const upcoming = (leaves ?? []).filter((l) => new Date(l.endsAt).getTime() >= now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const sorted = [...(sessions ?? [])].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);

  return (
    <SolidPanel labelledBy="tt-h">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="tt-h" className="mr-auto flex items-center gap-2 text-lg font-bold text-ink">
          <Clock className="size-5" aria-hidden />
          OPD timetable
        </h2>
        {!readOnly ? (
          <Button variant="secondary" className="!h-10" onClick={() => openSession()} disabled={!departments.length} data-testid="add-session">
            <Plus className="size-4" aria-hidden />
            Add session
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] text-muted">Changes here are live at once (no draft): the website's booking slots follow this timetable. Hospital time.</p>
      {deps && !departments.length ? <p className="mt-3 text-[13px] text-muted">Publish the doctor with a department first; sessions belong to one of the doctor's departments.</p> : null}
      {sessions === null ? (
        <div className="mt-4 h-20 animate-pulse rounded-[18px] bg-[#eef3f8]" />
      ) : sorted.length === 0 ? (
        <p className="mt-4 text-[15px] text-muted">No OPD sessions yet. Patients cannot book this doctor online until a session is added.</p>
      ) : (
        <ul className="mt-4 grid gap-2" data-testid="sessions">
          {sorted.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[14px] border border-line px-4 py-3">
              <span className="w-28 shrink-0 font-semibold text-ink">{DAYS[s.weekday]}</span>
              <span className="font-semibold tabular-nums text-ink">
                {hhmm(s.startMinute)}–{hhmm(s.endMinute)}
              </span>
              <span className="min-w-0 flex-1 text-[13px] text-muted">
                {depName(s.departmentId)} · Room {s.room}, {s.floorEn} · {s.slotMinutes}-minute slots, up to {s.maxTokens} patients
              </span>
              {!readOnly ? (
                <span className="flex gap-1">
                  <Button variant="tertiary" className="!h-9" aria-label={`Edit ${DAYS[s.weekday]} ${hhmm(s.startMinute)} session`} onClick={() => openSession(s)}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button variant="tertiary" className="!h-9" aria-label={`Delete ${DAYS[s.weekday]} ${hhmm(s.startMinute)} session`} onClick={() => setRemove({ type: "schedules", id: s.id, what: `the ${DAYS[s.weekday]} ${hhmm(s.startMinute)} session` })}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <h3 className="mr-auto flex items-center gap-2 text-base font-bold text-ink">
          <CalendarOff className="size-5" aria-hidden />
          Leave
        </h3>
        {!readOnly ? (
          <Button
            variant="secondary"
            className="!h-10"
            onClick={() => {
              setErrors({});
              setLeave({ start: "", end: "", reasonTe: "", reasonEn: "" });
            }}
            data-testid="add-leave"
          >
            <Plus className="size-4" aria-hidden />
            Add leave
          </Button>
        ) : null}
      </div>
      {leaves === null ? null : upcoming.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">No leave coming up.</p>
      ) : (
        <ul className="mt-3 grid gap-2" data-testid="leaves">
          {upcoming.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[14px] border border-line px-4 py-3">
              <span className="font-semibold text-ink">
                {showIst(l.startsAt)} – {showIst(l.endsAt)}
              </span>
              <span className="min-w-0 flex-1 text-[13px] text-muted">{l.reasonEn ?? "No reason given"}</span>
              {!readOnly ? (
                <span className="flex gap-1">
                <Button
                  variant="tertiary"
                  className="!h-9"
                  aria-label={`Edit leave from ${showIst(l.startsAt)}`}
                  onClick={() => {
                    setErrors({});
                    setLeave({ id: l.id, start: isoToIst(l.startsAt), end: isoToIst(l.endsAt), reasonTe: l.reasonTe ?? "", reasonEn: l.reasonEn ?? "" });
                  }}
                >
                  <Pencil className="size-4" aria-hidden />
                </Button>
                <Button variant="tertiary" className="!h-9" aria-label={`Delete leave from ${showIst(l.startsAt)}`} onClick={() => setRemove({ type: "leaves", id: l.id, what: `the leave from ${showIst(l.startsAt)}` })}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!session} onClose={() => setSession(null)} fullWidth maxWidth="sm" aria-labelledby="sess-h" slotProps={{ paper: { sx: { borderRadius: "26px" } } }}>
        {session ? (
          <div className="grid gap-4 p-5">
            <h2 id="sess-h" className="text-lg font-bold text-ink">
              {session.id ? "Edit OPD session" : "Add OPD session"}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="s-dep" label="Department" error={errors.departmentId}>
                <SelectInput id="s-dep" options={departments} value={session.departmentId} onChange={(e) => setSession({ ...session, departmentId: e.target.value })} error={errors.departmentId} />
              </Field>
              <Field id="s-day" label="Day" error={errors.weekday}>
                <SelectInput id="s-day" options={DAYS.map((d, i) => ({ value: String(i), label: d }))} value={session.weekday} onChange={(e) => setSession({ ...session, weekday: e.target.value })} />
              </Field>
              <Field id="s-start" label="Starts" error={errors.startMinute}>
                <TextInput id="s-start" type="time" value={session.start} onChange={(e) => setSession({ ...session, start: e.target.value })} error={errors.startMinute} />
              </Field>
              <Field id="s-end" label="Ends" error={errors.endMinute}>
                <TextInput id="s-end" type="time" value={session.end} onChange={(e) => setSession({ ...session, end: e.target.value })} error={errors.endMinute} />
              </Field>
              <Field id="s-room" label="Room" error={errors.room}>
                <TextInput id="s-room" value={session.room} onChange={(e) => setSession({ ...session, room: e.target.value })} error={errors.room} maxLength={40} />
              </Field>
              <div />
              <Field id="s-fte" label="Floor (Telugu)" error={errors.floorTe}>
                <TextInput id="s-fte" lang="te" style={teFont} value={session.floorTe} onChange={(e) => setSession({ ...session, floorTe: e.target.value })} error={errors.floorTe} maxLength={80} />
              </Field>
              <Field id="s-fen" label="Floor (English)" error={errors.floorEn}>
                <TextInput id="s-fen" value={session.floorEn} onChange={(e) => setSession({ ...session, floorEn: e.target.value })} error={errors.floorEn} maxLength={80} />
              </Field>
              <Field id="s-slot" label="Minutes per patient" error={errors.slotMinutes}>
                <TextInput id="s-slot" type="number" inputMode="numeric" min={5} max={120} value={session.slotMinutes} onChange={(e) => setSession({ ...session, slotMinutes: e.target.value })} error={errors.slotMinutes} />
              </Field>
              <Field id="s-max" label="Most patients in the session" error={errors.maxTokens}>
                <TextInput id="s-max" type="number" inputMode="numeric" min={1} max={500} value={session.maxTokens} onChange={(e) => setSession({ ...session, maxTokens: e.target.value })} error={errors.maxTokens} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="tertiary" onClick={() => setSession(null)}>
                Cancel
              </Button>
              <Button variant="secondary" onClick={() => void saveSession()} disabled={busy} data-testid="save-session">
                {busy ? "Saving…" : "Save session"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={!!leave} onClose={() => setLeave(null)} fullWidth maxWidth="sm" aria-labelledby="leave-h" slotProps={{ paper: { sx: { borderRadius: "26px" } } }}>
        {leave ? (
          <div className="grid gap-4 p-5">
            <h2 id="leave-h" className="text-lg font-bold text-ink">
              {leave.id ? "Edit leave" : "Add leave"}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="l-start" label="From (hospital time)" error={errors.startsAt}>
                <TextInput id="l-start" type="datetime-local" value={leave.start} onChange={(e) => setLeave({ ...leave, start: e.target.value })} error={errors.startsAt} />
              </Field>
              <Field id="l-end" label="Until (hospital time)" error={errors.endsAt}>
                <TextInput id="l-end" type="datetime-local" value={leave.end} onChange={(e) => setLeave({ ...leave, end: e.target.value })} error={errors.endsAt} />
              </Field>
              <Field id="l-rte" label="Reason (Telugu)" error={errors.reasonTe}>
                <TextInput id="l-rte" lang="te" style={teFont} value={leave.reasonTe} onChange={(e) => setLeave({ ...leave, reasonTe: e.target.value })} error={errors.reasonTe} maxLength={300} />
              </Field>
              <Field id="l-ren" label="Reason (English)" error={errors.reasonEn}>
                <TextInput id="l-ren" value={leave.reasonEn} onChange={(e) => setLeave({ ...leave, reasonEn: e.target.value })} error={errors.reasonEn} maxLength={300} />
              </Field>
            </div>
            <p className="text-[13px] text-muted">The reason is optional; if you give one, give it in both languages. Bookings already made in this time are not cancelled; they are flagged for the front desk to rebook.</p>
            <div className="flex justify-end gap-2">
              <Button variant="tertiary" onClick={() => setLeave(null)}>
                Cancel
              </Button>
              <Button variant="secondary" onClick={() => void saveLeave()} disabled={busy} data-testid="save-leave">
                {busy ? "Saving…" : leave.id ? "Save leave" : "Add leave"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={!!remove}
        title={`Delete ${remove?.what ?? ""}?`}
        body={remove?.type === "schedules" ? "Booking slots for this session disappear from the website at once. Bookings already made stay." : "The doctor becomes bookable again in that time."}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!remove) return;
          try {
            await plainDelete(remove.type, remove.id);
            notify.ok("Deleted.");
            await load();
          } catch (x) {
            notify.error(x instanceof ApiError ? x.message : "Could not delete it.");
          } finally {
            setRemove(null);
          }
        }}
        onClose={() => setRemove(null)}
      />
    </SolidPanel>
  );
}
