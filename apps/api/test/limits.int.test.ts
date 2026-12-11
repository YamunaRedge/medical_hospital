/**
 * Rate limits (real Redis store) and real message delivery through Mailpit, the dev inbox.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness } from "./harness.ts";

const limited = new Harness("limits", { rateLimit: { loginPerMinute: 3, otpPerMinute: 4, globalPerMinute: 15, searchPerMinute: 5 } });
const mailpit = new Harness("mailpit", { adapters: "real" });
const MAILPIT = `http://localhost:${process.env.MAILPIT_UI_PORT ?? "8025"}`;

beforeAll(async () => {
  await limited.start();
  await mailpit.start();
});
afterAll(async () => {
  limited.checkLogs();
  mailpit.checkLogs();
  await limited.stop();
  await mailpit.stop();
});

describe("rate limiting (Redis-backed, per client IP)", () => {
  it("login: the 4th attempt within a minute from one IP gets 429 rate_limited with Retry-After; another IP is unaffected", async () => {
    const c = limited.client("portal_reception");
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await c.post("/v1/auth/login", { identifier: `nobody-${limited.tag}`, password: "x-wrong-pass", portal: "portal_reception" })).statusCode);
    expect(statuses).toEqual([401, 401, 401, 429]);
    const r = await c.post("/v1/auth/login", { identifier: `nobody-${limited.tag}`, password: "x-wrong-pass", portal: "portal_reception" });
    expect(r.statusCode).toBe(429);
    expect(r.json()).toMatchObject({ code: "rate_limited", message: "Too many requests" });
    expect(Number(r.headers["retry-after"])).toBeGreaterThan(0);
    expect((await limited.client("portal_reception").post("/v1/auth/login", { identifier: `nobody-${limited.tag}`, password: "x-wrong-pass", portal: "portal_reception" })).statusCode).toBe(401);
  });

  it("OTP request per IP: 5th request from one IP is 429 even for different mobiles", async () => {
    const c = limited.client("portal_patient");
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await c.post("/v1/auth/otp/request", { mobile: limited.uniqueMobile() })).statusCode);
    expect(statuses).toEqual([202, 202, 202, 202, 429]);
  });

  it("global limit applies to every /v1 route", async () => {
    const c = limited.client("web_hospital");
    const statuses: number[] = [];
    for (let i = 0; i < 16; i++) statuses.push((await c.get("/v1/public/settings")).statusCode);
    expect(statuses.slice(0, 15).every((s) => s === 200)).toBe(true);
    expect(statuses[15]).toBe(429);
  });

  it("site page renders (GET with the site-read token) are not counted; a wrong token, no token or a POST are", async () => {
    const token = { "x-nmh-site-token": limited.deps.keys.siteRead.toString("hex") };
    const site = limited.client("web_hospital");
    const reads: number[] = [];
    for (let i = 0; i < 30; i++) reads.push((await site.get("/v1/public/settings", token)).statusCode);
    expect(new Set(reads)).toEqual(new Set([200])); // twice the global limit, one address
    // The same address without the token still has its whole budget, so the token reads were not counted.
    const plain: number[] = [];
    for (let i = 0; i < 16; i++) plain.push((await site.get("/v1/public/settings")).statusCode);
    expect(plain.slice(0, 15).every((s) => s === 200)).toBe(true);
    expect(plain[15]).toBe(429);

    const wrong = limited.client("web_hospital");
    const bad: number[] = [];
    for (let i = 0; i < 16; i++) bad.push((await wrong.get("/v1/public/settings", { "x-nmh-site-token": "0".repeat(64) })).statusCode);
    expect(bad[15]).toBe(429);

    // A GET route with its own limit keeps it with the token (public token lookup: 60 a minute).
    const lookup = limited.client("web_hospital");
    const looks: number[] = [];
    for (let i = 0; i < 61; i++) looks.push((await lookup.get(`/v1/queue/00000000-0000-0000-0000-000000000000/number/${i + 1}`, token)).statusCode);
    expect(looks.slice(0, 60).includes(429)).toBe(false);
    expect(looks[60]).toBe(429);

    // Search (each new query is a database search) keeps its own limit with the token: 5 here.
    const searcher = limited.client("web_hospital");
    const searches: number[] = [];
    for (let i = 0; i < 6; i++) searches.push((await searcher.get(`/v1/public/search?q=heart${i}`, token)).statusCode);
    expect(searches).toEqual([200, 200, 200, 200, 200, 429]);

    // Writes are never exempt: the login limit (3) still applies with the token.
    const w = limited.client("portal_reception");
    const posts: number[] = [];
    for (let i = 0; i < 4; i++) posts.push((await w.post("/v1/auth/login", { identifier: `nobody2-${limited.tag}`, password: "x-wrong-pass", portal: "portal_reception" }, token)).statusCode);
    expect(posts).toEqual([401, 401, 401, 429]);
  });

  it("health endpoints are never rate limited (probes)", async () => {
    const statuses = new Set<number>();
    for (let i = 0; i < 20; i++) statuses.add((await limited.app.inject({ method: "GET", url: "/healthz", remoteAddress: "10.9.9.9" })).statusCode);
    expect([...statuses]).toEqual([200]);
  });
});

describe("dev inbox delivery (Mailpit)", () => {
  it("an OTP goes to Mailpit as <mobile>@sms.mock (never to a log) and signs the patient in", async () => {
    const mobile = mailpit.uniqueMobile();
    const c = mailpit.client("portal_patient");
    expect((await c.post("/v1/auth/otp/request", { mobile })).statusCode).toBe(202);
    let text = "";
    for (let i = 0; i < 50 && !text; i++) {
      const search = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${mobile}@sms.mock`)}`)).json()) as { messages: { ID: string }[] };
      if (search.messages.length) {
        const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${search.messages[0]!.ID}`)).json()) as { Text: string; ID: string };
        text = msg.Text;
        await fetch(`${MAILPIT}/api/v1/messages`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ IDs: [msg.ID] }) });
      } else await new Promise((r) => setTimeout(r, 100));
    }
    const code = mailpit.secret(/(\d{6})/.exec(text)?.[1] ?? "");
    expect(code).toMatch(/^\d{6}$/);
    expect(text).toContain("నారాయణ హాస్పిటల్");
    expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
    const m = await mailpit.db.message.findFirstOrThrow({ where: { toAddress: mobile } });
    expect(m).toMatchObject({ status: "sent", templateKey: "auth.otp" });
    expect(m.body).not.toContain(code);
  });
});
