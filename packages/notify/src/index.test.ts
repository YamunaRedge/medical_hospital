import { describe, expect, it } from "vitest";
import {
  ConsoleAdapter,
  DevInboxAdapter,
  HttpSmsAdapter,
  inQuietHours,
  maskAddress,
  MemoryAdapter,
  PermanentSendError,
  renderTemplate,
  templateVariables,
  WhatsAppCloudAdapter,
} from "./index.ts";

const msg = { channel: "sms" as const, to: "9876543210", body: "Your code is 482913", locale: "te" as const, templateKey: "auth.otp" };

describe("templates", () => {
  it("fills placeholders and refuses to send half-filled text", () => {
    expect(renderTemplate("కోడ్ {{code}} ({{ minutes }} నిమిషాలు)", { code: "123456", minutes: 5 })).toBe("కోడ్ 123456 (5 నిమిషాలు)");
    expect(() => renderTemplate("Hi {{name}}", {})).toThrow(/name/);
    expect(templateVariables("{{a}} {{b}} {{a}}")).toEqual(["a", "b"]);
  });
});

describe("masking and quiet hours", () => {
  it("masks mobiles and emails", () => {
    expect(maskAddress("9876543210")).toBe("98******10");
    expect(maskAddress("ravi@example.com")).toBe("r***@example.com");
  });
  it("handles windows that cross midnight", () => {
    expect(inQuietHours(23 * 60, 22 * 60, 7 * 60)).toBe(true);
    expect(inQuietHours(6 * 60, 22 * 60, 7 * 60)).toBe(true);
    expect(inQuietHours(12 * 60, 22 * 60, 7 * 60)).toBe(false);
    expect(inQuietHours(12 * 60, null, null)).toBe(false);
  });
});

describe("ConsoleAdapter", () => {
  it("logs metadata only: never the body (it may hold an OTP)", async () => {
    const lines: object[] = [];
    await new ConsoleAdapter({ info: (o) => lines.push(o) }).send(msg);
    const text = JSON.stringify(lines);
    expect(text).not.toContain("482913");
    expect(text).not.toContain("9876543210");
    expect(text).toContain("98******10");
  });
});

describe("DevInboxAdapter", () => {
  it("refuses to run in production", () => {
    expect(() => new DevInboxAdapter({ host: "localhost", port: 1025, from: "a@b.c" }, "production")).toThrow(/production/);
  });
});

describe("HTTP providers", () => {
  const fakeFetch = (status: number, body: unknown) => {
    const calls: { url: string; body: string }[] = [];
    const f = async (url: string, init: { body: string }) => {
      calls.push({ url, body: init.body });
      return { ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) };
    };
    return { f, calls };
  };

  it("SMS gateway: success returns the provider id; 4xx is permanent, 5xx is retryable", async () => {
    const ok = fakeFetch(200, { id: "sms-1" });
    const a = new HttpSmsAdapter({ url: "https://sms.example/send", apiKey: "k", senderId: "NMHOSP" }, ok.f);
    await expect(a.send(msg)).resolves.toEqual({ providerId: "sms-1" });
    expect(JSON.parse(ok.calls[0]!.body)).toMatchObject({ to: "919876543210", sender: "NMHOSP" });
    await expect(new HttpSmsAdapter({ url: "u", apiKey: "k", senderId: "s" }, fakeFetch(400, {}).f).send(msg)).rejects.toBeInstanceOf(PermanentSendError);
    const transient = new HttpSmsAdapter({ url: "u", apiKey: "k", senderId: "s" }, fakeFetch(503, {}).f).send(msg);
    await expect(transient).rejects.toThrow(/503/);
    await expect(transient).rejects.not.toBeInstanceOf(PermanentSendError);
  });

  it("WhatsApp Cloud: needs an approved template; posts a template message", async () => {
    const ok = fakeFetch(200, { messages: [{ id: "wamid.1" }] });
    const a = new WhatsAppCloudAdapter({ phoneNumberId: "123", accessToken: "t" }, ok.f);
    const wa = { ...msg, channel: "whatsapp" as const };
    await expect(a.send(wa)).rejects.toBeInstanceOf(PermanentSendError);
    await expect(a.send({ ...wa, providerTemplateId: "otp_te" })).resolves.toEqual({ providerId: "wamid.1" });
    expect(ok.calls[0]!.url).toContain("/123/messages");
    expect(JSON.parse(ok.calls[0]!.body)).toMatchObject({ to: "919876543210", type: "template", template: { name: "otp_te", language: { code: "te" } } });
  });
});

describe("MemoryAdapter", () => {
  it("records sends and can simulate transient and permanent failures", async () => {
    const m = new MemoryAdapter();
    m.failNext(1);
    await expect(m.send(msg)).rejects.toThrow(/transient/);
    await m.send(msg);
    m.failNext(1, true);
    await expect(m.send(msg)).rejects.toBeInstanceOf(PermanentSendError);
    expect(m.sent).toHaveLength(1);
  });
});
