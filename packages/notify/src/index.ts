/**
 * Notification channel adapters and template rendering.
 *
 * Every channel (whatsapp, sms, email, push) is reached through one ChannelAdapter interface,
 * so providers can be swapped by configuration:
 *   email:     SmtpAdapter (Mailpit in dev, any SMTP relay in production)
 *   whatsapp:  WhatsAppCloudAdapter (Meta Cloud API)  | DevInboxAdapter (dev mock)
 *   sms:       HttpSmsAdapter (generic HTTP gateway)   | DevInboxAdapter (dev mock)
 *   any:       ConsoleAdapter (metadata only)          | MemoryAdapter (tests)
 *
 * Message bodies may contain one-time codes, so no adapter ever writes a body to a log. The
 * dev mocks deliver to the Mailpit inbox (http://localhost:8025), never to stdout.
 */
import nodemailer, { type Transporter } from "nodemailer";

export type Channel = "whatsapp" | "sms" | "email" | "push";

export interface OutgoingMessage {
  channel: Channel;
  /** Normalised mobile (10 digits) or email address. */
  to: string;
  body: string;
  subject?: string;
  locale: "te" | "en";
  templateKey?: string;
  /** Provider template id (WhatsApp approved template, DLT id). */
  providerTemplateId?: string | null;
}

export interface SendResult {
  providerId: string;
}

export interface ChannelAdapter {
  readonly name: string;
  send(msg: OutgoingMessage): Promise<SendResult>;
}

/** Raised for failures a retry cannot fix (bad address, rejected template): go straight to dead. */
export class PermanentSendError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentSendError";
  }
}

/** Minimal logger shape (pino-compatible). */
export interface MetaLogger {
  info(obj: object, msg?: string): void;
}

// ---------------------------------------------------------------- helpers

/** "9876543210" -> "98******10", "ravi@example.com" -> "r***@example.com". */
export function maskAddress(addr: string): string {
  const at = addr.indexOf("@");
  if (at > 0) return `${addr[0]}***${addr.slice(at)}`;
  if (addr.length <= 4) return "*".repeat(addr.length);
  return `${addr.slice(0, 2)}${"*".repeat(addr.length - 4)}${addr.slice(-2)}`;
}

/**
 * Renders {{name}} placeholders. Unknown placeholders are an error (a template must never be
 * sent half-filled). Values are plain text; templates are plain text (no HTML).
 */
export function renderTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g, (_m, name: string) => {
    if (!(name in vars)) throw new Error(`template variable "${name}" is missing`);
    return String(vars[name]);
  });
}

/** Placeholder names used by a template, e.g. ["code", "minutes"]. */
export function templateVariables(template: string): string[] {
  return [...new Set([...template.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g)].map((m) => m[1]!))];
}

/** Is `minuteOfDay` inside quiet hours [start, end)? Handles windows that cross midnight. */
export function inQuietHours(minuteOfDay: number, start: number | null | undefined, end: number | null | undefined): boolean {
  if (start === null || start === undefined || end === null || end === undefined || start === end) return false;
  return start < end ? minuteOfDay >= start && minuteOfDay < end : minuteOfDay >= start || minuteOfDay < end;
}

// ---------------------------------------------------------------- adapters

/** Logs that a message went out (channel, masked recipient, template), never the body. */
export class ConsoleAdapter implements ChannelAdapter {
  readonly name = "console";
  private seq = 0;
  constructor(private readonly log: MetaLogger) {}
  async send(msg: OutgoingMessage): Promise<SendResult> {
    const providerId = `console-${Date.now()}-${++this.seq}`;
    this.log.info({ channel: msg.channel, to: maskAddress(msg.to), templateKey: msg.templateKey, bodyChars: msg.body.length, providerId }, "message sent (console)");
    return { providerId };
  }
}

export interface SmtpOptions {
  host: string;
  port: number;
  from: string;
  secure?: boolean;
  auth?: { user: string; pass: string };
}

/** Email over SMTP (Mailpit in dev). */
export class SmtpAdapter implements ChannelAdapter {
  readonly name: string = "smtp";
  protected readonly transport: Transporter;
  constructor(protected readonly opts: SmtpOptions) {
    this.transport = nodemailer.createTransport({
      host: opts.host,
      port: opts.port,
      secure: opts.secure ?? false,
      auth: opts.auth,
      // Mailpit speaks plain SMTP; production relays negotiate STARTTLS.
      ignoreTLS: !opts.secure && !opts.auth,
      logger: false,
      debug: false,
    });
  }
  async send(msg: OutgoingMessage): Promise<SendResult> {
    if (msg.channel !== "email") throw new PermanentSendError(`smtp cannot send ${msg.channel}`);
    const info = await this.transport.sendMail({ from: this.opts.from, to: msg.to, subject: msg.subject ?? "Narayana", text: msg.body });
    return { providerId: info.messageId };
  }
  close(): void {
    this.transport.close();
  }
}

/**
 * Dev mock for WhatsApp/SMS: delivers the message to the Mailpit inbox as an email to
 * <mobile>@<channel>.mock, so developers (and integration tests) can read OTPs without the
 * code ever touching a log. Refuses to run in production.
 */
export class DevInboxAdapter extends SmtpAdapter {
  override readonly name = "dev-inbox";
  constructor(opts: SmtpOptions, nodeEnv: string) {
    if (nodeEnv === "production") throw new Error("DevInboxAdapter must not be used in production");
    super(opts);
  }
  override async send(msg: OutgoingMessage): Promise<SendResult> {
    const info = await this.transport.sendMail({
      from: this.opts.from,
      to: `${msg.to}@${msg.channel}.mock`,
      subject: `[${msg.channel}] ${msg.templateKey ?? "message"}`,
      text: msg.body,
      headers: { "X-NMH-Channel": msg.channel, "X-NMH-Template": msg.templateKey ?? "" },
    });
    return { providerId: info.messageId };
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

/** WhatsApp Cloud API (template messages). */
export class WhatsAppCloudAdapter implements ChannelAdapter {
  readonly name = "whatsapp-cloud";
  constructor(
    private readonly opts: { phoneNumberId: string; accessToken: string; apiVersion?: string },
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}
  async send(msg: OutgoingMessage): Promise<SendResult> {
    if (msg.channel !== "whatsapp") throw new PermanentSendError(`whatsapp-cloud cannot send ${msg.channel}`);
    if (!msg.providerTemplateId) throw new PermanentSendError("WhatsApp business messages need an approved template id");
    const res = await this.fetchImpl(`https://graph.facebook.com/${this.opts.apiVersion ?? "v21.0"}/${this.opts.phoneNumberId}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.opts.accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: `91${msg.to}`,
        type: "template",
        template: { name: msg.providerTemplateId, language: { code: msg.locale === "te" ? "te" : "en" }, components: [{ type: "body", parameters: [{ type: "text", text: msg.body }] }] },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const err = `whatsapp-cloud HTTP ${res.status}`;
      if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new PermanentSendError(err);
      throw new Error(err);
    }
    const body = (await res.json()) as { messages?: { id?: string }[] };
    return { providerId: body.messages?.[0]?.id ?? "unknown" };
  }
}

/** Generic HTTP SMS gateway: POST {apiKey, sender, to, text, templateId}. */
export class HttpSmsAdapter implements ChannelAdapter {
  readonly name = "http-sms";
  constructor(
    private readonly opts: { url: string; apiKey: string; senderId: string },
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}
  async send(msg: OutgoingMessage): Promise<SendResult> {
    if (msg.channel !== "sms") throw new PermanentSendError(`http-sms cannot send ${msg.channel}`);
    const res = await this.fetchImpl(this.opts.url, {
      method: "POST",
      headers: { authorization: `Bearer ${this.opts.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ sender: this.opts.senderId, to: `91${msg.to}`, text: msg.body, templateId: msg.providerTemplateId ?? undefined }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const err = `http-sms HTTP ${res.status}`;
      if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new PermanentSendError(err);
      throw new Error(err);
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string; messageId?: string };
    return { providerId: body.id ?? body.messageId ?? "unknown" };
  }
}

/** In-memory adapter for tests: records messages; can be told to fail the next N sends. */
export class MemoryAdapter implements ChannelAdapter {
  readonly name = "memory";
  readonly sent: OutgoingMessage[] = [];
  private failures = 0;
  private permanent = false;
  failNext(times: number, permanent = false): void {
    this.failures = times;
    this.permanent = permanent;
  }
  async send(msg: OutgoingMessage): Promise<SendResult> {
    if (this.failures > 0) {
      this.failures--;
      throw this.permanent ? new PermanentSendError("memory: permanent failure") : new Error("memory: transient failure");
    }
    this.sent.push(msg);
    return { providerId: `memory-${this.sent.length}` };
  }
}

/** Channel -> adapter routing. */
export class AdapterRegistry {
  constructor(private readonly byChannel: Partial<Record<Channel, ChannelAdapter>>) {}
  for(channel: Channel): ChannelAdapter {
    const a = this.byChannel[channel];
    if (!a) throw new PermanentSendError(`no adapter configured for ${channel}`);
    return a;
  }
}
