/**
 * Payment providers behind one interface (BUILD_PROMPT 4.2 #9): Mock (dev/demo) and Razorpay.
 * The webhook is the only source of truth for "paid": the API never trusts a browser redirect.
 * Signature: HMAC-SHA256 of the raw request body with the provider's webhook secret
 * (Razorpay's X-Razorpay-Signature scheme; the mock uses the same scheme with its own secret).
 */
import { createHmac, randomBytes } from "node:crypto";
import { safeEqual } from "./crypto.ts";

export interface WebhookPayment {
  eventId: string;
  type: "payment.captured" | "payment.failed" | "refund.processed" | "refund.failed" | "other";
  orderRef: string | null; // our PaymentIntent.providerRef
  paymentRef: string | null;
  amountPaise: number | null;
  method: string | null;
  reason: string | null;
  /** Refund events: the gateway's refund id, and our Refund id (sent as notes.refund_id). */
  refundRef: string | null;
  refundId: string | null;
}

/** The gateway answered and refused the refund: no money moved. Any other error is ambiguous. */
export class RefundDeclinedError extends Error {}

export interface PaymentProviderApi {
  readonly name: "mock" | "razorpay";
  createOrder(args: { amountPaise: number; receipt: string; idempotencyKey: string }): Promise<{ providerRef: string; checkout: Record<string, unknown> }>;
  /**
   * `refundId` (our Refund row, recorded as pending before the call) is the idempotency key, so a
   * retried call never refunds twice. Throws RefundDeclinedError on a definite refusal.
   */
  refund(args: { paymentRef: string; amountPaise: number; refundId: string }): Promise<{ refundRef: string; status: "succeeded" | "pending" }>;
  verifySignature(rawBody: Buffer, signature: string | undefined): boolean;
  /** `eventIdHeader`: Razorpay sends the unique event id in X-Razorpay-Event-Id, not in the body. */
  parseWebhook(body: unknown, eventIdHeader?: string): WebhookPayment;
}

export function hmacSignature(secret: string, rawBody: Buffer): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

/** Razorpay-shaped webhook body; the mock produces the same shape so one parser serves both. */
function parseRazorpayShape(body: unknown, eventIdHeader?: string): WebhookPayment {
  const b = body as {
    id?: string;
    event?: string;
    payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; method?: string; error_description?: string } }; refund?: { entity?: { id?: string; notes?: { refund_id?: unknown } } } };
  };
  const p = b.payload?.payment?.entity;
  const r = b.payload?.refund?.entity;
  const known = ["payment.captured", "payment.failed", "refund.processed", "refund.failed"] as const;
  const type = (known as readonly string[]).includes(b.event ?? "") ? (b.event as (typeof known)[number]) : "other";
  return {
    refundRef: typeof r?.id === "string" ? r.id : null,
    refundId: typeof r?.notes?.refund_id === "string" ? r.notes.refund_id.slice(0, 40) : null,
    eventId: String(eventIdHeader || b.id || "").slice(0, 100),
    type,
    orderRef: p?.order_id ?? null,
    paymentRef: p?.id ?? null,
    amountPaise: typeof p?.amount === "number" ? p.amount : null,
    method: p?.method ?? null,
    reason: p?.error_description ?? null,
  };
}

export class MockProvider implements PaymentProviderApi {
  readonly name = "mock" as const;
  constructor(private readonly webhookSecret: string) {}
  async createOrder(a: { amountPaise: number; receipt: string }) {
    const providerRef = `order_mock_${randomBytes(8).toString("hex")}`;
    return { providerRef, checkout: { provider: "mock", orderId: providerRef, amountPaise: a.amountPaise, note: "Demo payment: no money moves" } };
  }
  /** Test/demo control of how the mock gateway answers the next refunds (it never moves money). */
  refundOutcome: "succeeded" | "pending" | "declined" | "error" = "succeeded";
  /** Refund ids seen, by idempotency key: a repeated key returns the same refund, as Razorpay does. */
  readonly refunds = new Map<string, string>();
  async refund(a: { refundId: string }) {
    if (this.refundOutcome === "declined") throw new RefundDeclinedError("declined by the gateway (mock)");
    const refundRef = this.refunds.get(a.refundId) ?? `rfnd_mock_${randomBytes(8).toString("hex")}`;
    this.refunds.set(a.refundId, refundRef);
    if (this.refundOutcome === "error") throw new Error("gateway timeout (mock)"); // ambiguous: it may have been created
    return { refundRef, status: this.refundOutcome === "pending" ? ("pending" as const) : ("succeeded" as const) };
  }
  /** Dev/test only: the signed refund webhook the gateway would send when a refund settles. */
  simulateRefund(args: { refundRef: string; refundId: string; outcome: "processed" | "failed" }): { body: Buffer; signature: string } {
    const body = Buffer.from(JSON.stringify({ id: `evt_mock_${randomBytes(8).toString("hex")}`, event: `refund.${args.outcome}`, payload: { refund: { entity: { id: args.refundRef, status: args.outcome, notes: { refund_id: args.refundId } } } } }));
    return { body, signature: hmacSignature(this.webhookSecret, body) };
  }
  verifySignature(rawBody: Buffer, signature: string | undefined): boolean {
    return typeof signature === "string" && safeEqual(signature, hmacSignature(this.webhookSecret, rawBody));
  }
  parseWebhook(body: unknown, eventIdHeader?: string) {
    return parseRazorpayShape(body, eventIdHeader);
  }
  /** Dev/demo only: what the mock "gateway" would POST to our webhook when the payer pays. */
  simulate(args: { orderRef: string; amountPaise: number; outcome: "captured" | "failed"; method?: string }): { body: Buffer; signature: string } {
    const body = Buffer.from(
      JSON.stringify({
        id: `evt_mock_${randomBytes(8).toString("hex")}`,
        event: args.outcome === "captured" ? "payment.captured" : "payment.failed",
        payload: { payment: { entity: { id: `pay_mock_${randomBytes(8).toString("hex")}`, order_id: args.orderRef, amount: args.amountPaise, method: args.method ?? "upi", error_description: args.outcome === "failed" ? "declined by the bank (mock)" : undefined } } },
      }),
    );
    return { body, signature: hmacSignature(this.webhookSecret, body) };
  }
}

export class RazorpayProvider implements PaymentProviderApi {
  readonly name = "razorpay" as const;
  constructor(
    private readonly opts: { keyId: string; keySecret: string; webhookSecret: string },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}
  private auth() {
    return `Basic ${Buffer.from(`${this.opts.keyId}:${this.opts.keySecret}`).toString("base64")}`;
  }
  async createOrder(a: { amountPaise: number; receipt: string; idempotencyKey: string }) {
    const r = await this.fetchImpl("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { authorization: this.auth(), "content-type": "application/json", "x-razorpay-idempotency-key": a.idempotencyKey },
      body: JSON.stringify({ amount: a.amountPaise, currency: "INR", receipt: a.receipt }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`razorpay order failed: HTTP ${r.status}`);
    const j = (await r.json()) as { id: string };
    return { providerRef: j.id, checkout: { provider: "razorpay", keyId: this.opts.keyId, orderId: j.id, amountPaise: a.amountPaise } };
  }
  async refund(a: { paymentRef: string; amountPaise: number; refundId: string }) {
    const r = await this.fetchImpl(`https://api.razorpay.com/v1/payments/${encodeURIComponent(a.paymentRef)}/refund`, {
      method: "POST",
      headers: { authorization: this.auth(), "content-type": "application/json", "x-razorpay-idempotency-key": a.refundId },
      body: JSON.stringify({ amount: a.amountPaise, notes: { refund_id: a.refundId } }),
      signal: AbortSignal.timeout(10_000),
    });
    // 400 = Razorpay refused it (e.g. more than the captured amount): definite, nothing moved.
    if (r.status === 400) throw new RefundDeclinedError("razorpay declined the refund: HTTP 400");
    if (!r.ok) throw new Error(`razorpay refund failed: HTTP ${r.status}`);
    const j = (await r.json()) as { id: string; status: string };
    if (j.status === "failed") throw new RefundDeclinedError("razorpay refund failed");
    return { refundRef: j.id, status: j.status === "processed" ? ("succeeded" as const) : ("pending" as const) };
  }
  verifySignature(rawBody: Buffer, signature: string | undefined): boolean {
    return typeof signature === "string" && safeEqual(signature, hmacSignature(this.opts.webhookSecret, rawBody));
  }
  parseWebhook(body: unknown, eventIdHeader?: string) {
    return parseRazorpayShape(body, eventIdHeader);
  }
}
