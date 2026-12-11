import { describe, expect, it } from "vitest";
import { hmacSignature, MockProvider, RazorpayProvider, RefundDeclinedError } from "./payments.ts";

/** A Razorpay `payment.captured` webhook as Razorpay sends it: no top-level id; the event id is a header. */
const razorpayBody = Buffer.from(
  JSON.stringify({
    entity: "event",
    account_id: "acc_TEST",
    event: "payment.captured",
    contains: ["payment"],
    payload: { payment: { entity: { id: "pay_TEST1", entity: "payment", amount: 50000, currency: "INR", status: "captured", order_id: "order_TEST1", method: "upi" } } },
    created_at: 1_790_000_000,
  }),
);

describe("payment providers", () => {
  const rp = new RazorpayProvider({ keyId: "rzp_test", keySecret: "s", webhookSecret: "whsec_test" });

  it("Razorpay: the signature is HMAC-SHA256 of the raw body; any change or a wrong secret fails", () => {
    const sig = hmacSignature("whsec_test", razorpayBody);
    expect(rp.verifySignature(razorpayBody, sig)).toBe(true);
    expect(rp.verifySignature(Buffer.from(razorpayBody.toString().replace("50000", "5000")), sig)).toBe(false);
    expect(rp.verifySignature(razorpayBody, hmacSignature("other", razorpayBody))).toBe(false);
    expect(rp.verifySignature(razorpayBody, undefined)).toBe(false);
  });

  it("Razorpay: the event id comes from X-Razorpay-Event-Id (the body has none)", () => {
    expect(rp.parseWebhook(JSON.parse(razorpayBody.toString()), "evt_HEADER1")).toEqual({
      eventId: "evt_HEADER1",
      type: "payment.captured",
      orderRef: "order_TEST1",
      paymentRef: "pay_TEST1",
      amountPaise: 50000,
      method: "upi",
      reason: null,
      refundRef: null,
      refundId: null,
    });
    expect(rp.parseWebhook(JSON.parse(razorpayBody.toString())).eventId).toBe("");
  });

  it("mock: simulated webhooks carry an id, verify, and use the same parser", () => {
    const m = new MockProvider("mock-secret");
    const { body, signature } = m.simulate({ orderRef: "order_mock_1", amountPaise: 1234, outcome: "captured" });
    expect(m.verifySignature(body, signature)).toBe(true);
    expect(m.parseWebhook(JSON.parse(body.toString()))).toMatchObject({ type: "payment.captured", orderRef: "order_mock_1", amountPaise: 1234 });
    expect(m.parseWebhook(JSON.parse(body.toString())).eventId).toMatch(/^evt_mock_/);
  });

  it("Razorpay refund: our Refund id is the idempotency key and notes.refund_id; 400 is a definite decline, 5xx is ambiguous", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const answer = { status: 200, body: { id: "rfnd_1", status: "pending" } as unknown };
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(answer.body), { status: answer.status });
    }) as unknown as typeof fetch;
    const p = new RazorpayProvider({ keyId: "rzp_test", keySecret: "s", webhookSecret: "w" }, fake);
    expect(await p.refund({ paymentRef: "pay_1", amountPaise: 500, refundId: "ref_ABC" })).toEqual({ refundRef: "rfnd_1", status: "pending" });
    expect((calls[0]!.init.headers as Record<string, string>)["x-razorpay-idempotency-key"]).toBe("ref_ABC");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ amount: 500, notes: { refund_id: "ref_ABC" } });
    answer.body = { id: "rfnd_1", status: "processed" };
    expect((await p.refund({ paymentRef: "pay_1", amountPaise: 500, refundId: "ref_ABC" })).status).toBe("succeeded");
    answer.status = 400;
    await expect(p.refund({ paymentRef: "pay_1", amountPaise: 500, refundId: "ref_X" })).rejects.toBeInstanceOf(RefundDeclinedError);
    answer.status = 502;
    const ambiguous = await p.refund({ paymentRef: "pay_1", amountPaise: 500, refundId: "ref_Y" }).catch((e: unknown) => e);
    expect(ambiguous).toBeInstanceOf(Error);
    expect(ambiguous).not.toBeInstanceOf(RefundDeclinedError);
  });

  it("refund webhooks: parsed with the gateway refund id and our Refund id", () => {
    const m = new MockProvider("mock-secret");
    const { body, signature } = m.simulateRefund({ refundRef: "rfnd_mock_1", refundId: "ref_ABC", outcome: "failed" });
    expect(m.verifySignature(body, signature)).toBe(true);
    expect(m.parseWebhook(JSON.parse(body.toString()))).toMatchObject({ type: "refund.failed", refundRef: "rfnd_mock_1", refundId: "ref_ABC" });
  });
});
