/**
 * Live queue over a REAL HTTP connection: the app listens on a port and the test reads the
 * Server-Sent Events stream with fetch(), exactly as a browser's EventSource would.
 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("queue");
let base = "";
let staff: Client;
let deptId = "";

interface Status {
  waiting: number;
  nowServing: { number: number; counter: string | null }[];
  avgConsultSeconds: number;
  avgSource: string;
  estimatedWaitMinutesForNext: number;
}

/** Minimal SSE client: collects `status` events; `next(pred)` resolves on the first matching new event. */
async function openStream(url: string) {
  const ctrl = new AbortController();
  const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "text/event-stream" } });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
  const events: Status[] = [];
  const waiters: { pred: (s: Status) => boolean; from: number; resolve: (s: Status) => void }[] = [];
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = block.split("\n").find((l) => l.startsWith("data: "));
          if (!block.split("\n").includes("event: status") || !data) continue;
          const s = JSON.parse(data.slice(6)) as Status;
          events.push(s);
          for (const w of [...waiters]) {
            if (events.length > w.from && w.pred(s)) {
              waiters.splice(waiters.indexOf(w), 1);
              w.resolve(s);
            }
          }
        }
      }
    } catch {
      /* aborted */
    }
  })();
  return {
    events,
    next(pred: (s: Status) => boolean, timeoutMs = 5_000): Promise<Status> {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no matching SSE event within ${timeoutMs} ms; last: ${JSON.stringify(events.at(-1))}`)), timeoutMs);
        waiters.push({ pred, from: events.length, resolve: (s) => (clearTimeout(timer), resolve(s)) });
      });
    },
    close: () => ctrl.abort(),
  };
}

beforeAll(async () => {
  await h.start();
  await h.app.listen({ port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${(h.app.server.address() as AddressInfo).port}`;
  const dep = await h.db.department.create({ data: { slug: `qdep-${h.tag}`, nameEn: "Queue Dept", nameTe: "క్యూ", summaryEn: "x", summaryTe: "x", categoryKey: "medical", status: "published", publishedAt: new Date(), mock: true } });
  deptId = dep.id;
  staff = await h.login(await h.createStaff(["reception"]), "portal_reception");
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

const minutes = (n: number) => n * 60_000;
/** Moves the test clock and refreshes the staff session (access cookies live 15 minutes). */
async function clockAt(ms: number) {
  h.clock.offsetMs = ms;
  expect((await staff.post("/v1/auth/refresh")).statusCode).toBe(200);
}

describe("live queue (SSE, real HTTP client)", () => {
  it("issue, call, skip, recall and complete each push a new status; the wait estimate comes from real consultations", async () => {
    const stream = await openStream(`${base}/v1/stream/queue/${deptId}`);
    try {
      await stream.next(() => true).catch(() => undefined); // the initial snapshot may already be in
      expect(stream.events[0]).toMatchObject({ waiting: 0, avgSource: "schedule" });

      const tokens: { id: string; number: number }[] = [];
      for (let i = 0; i < 4; i++) {
        const wait = stream.next((s) => s.waiting === i + 1);
        tokens.push((await staff.post("/v1/queue/tokens", { departmentId: deptId })).json());
        await wait;
      }
      expect(tokens.map((t) => t.number)).toEqual([1, 2, 3, 4]);

      // #1: called, consulted 4 minutes, completed
      let ev = stream.next((s) => s.nowServing.some((n) => n.number === 1));
      await staff.post(`/v1/queue/${deptId}/call-next`, { counter: "Room 7" });
      expect((await ev).waiting).toBe(3);
      await clockAt(minutes(4));
      ev = stream.next((s) => s.nowServing.length === 0 && s.waiting === 3);
      expect((await staff.post(`/v1/queue/tokens/${tokens[0]!.id}/complete`)).statusCode).toBe(200);
      await ev;

      // #2 called but not present: skipped
      await staff.post(`/v1/queue/${deptId}/call-next`, { counter: "Room 7" });
      ev = stream.next((s) => s.nowServing.length === 0 && s.waiting === 2);
      expect((await staff.post(`/v1/queue/tokens/${tokens[1]!.id}/skip`)).json()).toMatchObject({ status: "skipped" });
      await ev;

      // #3: 6 minutes
      await clockAt(minutes(5));
      await staff.post(`/v1/queue/${deptId}/call-next`, { counter: "Room 7" });
      await clockAt(minutes(11));
      await staff.post(`/v1/queue/tokens/${tokens[2]!.id}/complete`);

      // #2 comes back: recalled, 5 minutes
      ev = stream.next((s) => s.nowServing.some((n) => n.number === 2));
      expect((await staff.post(`/v1/queue/tokens/${tokens[1]!.id}/recall`)).json()).toMatchObject({ status: "called" });
      await ev;
      await clockAt(minutes(16));
      ev = stream.next((s) => s.avgSource === "today");
      expect((await staff.post(`/v1/queue/tokens/${tokens[1]!.id}/complete`)).statusCode).toBe(200);
      const final = await ev;

      // (4 + 6 + 5) / 3 minutes = 300 s, from today's real data; 1 waiting -> 5 minutes
      expect(final).toMatchObject({ avgConsultSeconds: 300, avgSource: "today", waiting: 1, estimatedWaitMinutesForNext: 5 });
      expect(stream.events.length).toBeGreaterThanOrEqual(10);
      const pos = (await staff.get(`/v1/queue/tokens/${tokens[3]!.id}`)).json<{ ahead: number; estimatedWaitMinutes: number }>();
      expect(pos).toEqual(expect.objectContaining({ ahead: 0, estimatedWaitMinutes: 5 }));
      const stat = await h.db.queueStat.findFirstOrThrow({ where: { departmentId: deptId } });
      expect(stat).toMatchObject({ avgConsultSeconds: 300, sampleSize: 3 });
    } finally {
      stream.close();
      h.clock.offsetMs = 0;
    }
  });

  it("illegal transitions are refused (409); public status carries no names", async () => {
    const t = (await staff.post("/v1/queue/tokens", { departmentId: deptId })).json<{ id: string }>();
    expect((await staff.post(`/v1/queue/tokens/${t.id}/complete`)).statusCode).toBe(409); // waiting -> done is not allowed
    const pub = await h.client("web_hospital").get(`/v1/queue/${deptId}/status`);
    expect(pub.statusCode).toBe(200);
    expect(JSON.stringify(pub.json())).not.toMatch(/patient|name|mobile/i);
  });

  it("public token lookup by number: position and wait, numbers only; an unknown number is 404", async () => {
    const t = (await staff.post("/v1/queue/tokens", { departmentId: deptId })).json<{ id: string; number: number }>();
    const pub = h.client("web_hospital");
    const r = await pub.get(`/v1/queue/${deptId}/number/${t.number}`);
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json<{ number: number; status: string; ahead: number; estimatedWaitMinutes: number }>();
    expect(body).toMatchObject({ number: t.number, status: "waiting" });
    expect(body.ahead).toBeGreaterThanOrEqual(0);
    expect(body.estimatedWaitMinutes).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toMatch(/patient|name|mobile|"id"/i);
    expect((await pub.get(`/v1/queue/${deptId}/number/9999`)).statusCode).toBe(404);
  });

  it("only queue staff can issue or call tokens; patients see only their own token", async () => {
    const doctor = await h.login(await h.createStaff(["doctor"]), "portal_doctor");
    expect((await doctor.post("/v1/queue/tokens", { departmentId: deptId })).statusCode).toBe(403);
    const t = (await staff.post("/v1/queue/tokens", { departmentId: deptId })).json<{ id: string }>();
    const mobile = h.uniqueMobile();
    const p = h.client("portal_patient");
    const code = await h.otpFor(p, mobile);
    await p.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
    expect((await p.get(`/v1/queue/tokens/${t.id}`)).statusCode).toBe(404);
  });

  it("an unknown department has no stream", async () => {
    expect((await fetch(`${base}/v1/stream/queue/c0000000000000000000000000`)).status).toBe(404);
  });
});
