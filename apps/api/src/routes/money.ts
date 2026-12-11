/** /v1/billing, /v1/payments (intents + gateway webhooks), /v1/stores */
import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  AddBillLine,
  AnyList,
  AnyRecord,
  BillListQuery,
  CartItemInput,
  CartQtyInput,
  CashCloseInput,
  Checkout,
  ClaimInput,
  ClaimUpdate,
  CounterPayment,
  CreateIntent,
  ErrorResponse,
  ExportQuery,
  IdParam,
  LabSlotQuery,
  PageQuery,
  RefundInput,
  StoreKindParam,
} from "@nmh/contracts";
import type { Deps } from "../deps.ts";
import { idempotent } from "../lib/idempotency.ts";
import { requireAuth, requirePermission, requireSignedIn } from "../plugins/auth.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();
const payHeaders = headers.extend({ "idempotency-key": z.string().describe("Required: a retry with the same key never records the payment twice") });

export const billingRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.billing;
  const tags = ["billing"];
  app.get("/bills", { preHandler: requirePermission("bill.read"), schema: { tags, summary: "Bills", headers, querystring: BillListQuery, response: { 200: AnyList, ...errors } }, handler: async (req) => s.list(req.query) });
  app.get("/bills/:id", { preHandler: requireSignedIn, schema: { tags, summary: "One bill (staff, or the patient it belongs to)", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.get(requireAuth(req), req.params.id) });
  app.post("/bills/:id/lines", { preHandler: requirePermission("bill.create"), schema: { tags, summary: "Add a manual line", headers, params: IdParam, body: AddBillLine, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.addLine(req, req.params.id, req.body) });
  app.post("/bills/:id/payments", {
    preHandler: requirePermission("payment.record"),
    schema: { tags, summary: "Record a counter payment (numbered receipt)", headers: payHeaders, params: IdParam, body: CounterPayment, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => {
      const auth = requireAuth(req);
      const r = await idempotent(app.deps, req, `POST /v1/billing/bills/${req.params.id}/payments`, auth.userId, async () => ({ status: 201, body: await s.counterPayment(req, auth, req.params.id, req.body) }));
      return reply.status(201).header("idempotent-replay", String(r.replayed)).send(r.body);
    },
  });
  app.post("/payments/:id/refunds", {
    preHandler: requirePermission("refund.create"),
    schema: { tags, summary: "Refund (never more than was paid; reverses the order when the bill is fully refunded)", headers: payHeaders, params: IdParam, body: RefundInput, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => {
      const auth = requireAuth(req);
      const r = await idempotent(app.deps, req, `POST /v1/billing/payments/${req.params.id}/refunds`, auth.userId, async () => ({ status: 201, body: await s.refund(req, auth, req.params.id, req.body) }));
      return reply.status(201).header("idempotent-replay", String(r.replayed)).send(r.body);
    },
  });
  app.get("/receipts/:receiptNo/pdf", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Receipt PDF (staff, or the patient it belongs to)", headers, params: z.object({ receiptNo: z.coerce.number().int().positive() }), response: { 200: z.any().describe("application/pdf"), ...errors } },
    handler: async (req, reply) => reply.header("content-type", "application/pdf").header("content-disposition", `attachment; filename="receipt-${req.params.receiptNo}.pdf"`).send(await s.receiptPdf(req, requireAuth(req), req.params.receiptNo)),
  });
  app.get("/claims", { preHandler: requirePermission("claim.manage"), schema: { tags, summary: "Scheme and insurance claims", headers, querystring: PageQuery.omit({ sort: true }), response: { 200: AnyList, ...errors } }, handler: async (req) => s.listClaims(req.query) });
  app.post("/claims", { preHandler: requirePermission("claim.manage"), schema: { tags, summary: "Start a claim", headers, body: ClaimInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.createClaim(req, req.body)) });
  app.patch("/claims/:id", { preHandler: requirePermission("claim.manage"), schema: { tags, summary: "Move a claim along (submitted, query, approved, settled ...)", headers, params: IdParam, body: ClaimUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateClaim(req, req.params.id, req.body) });
  app.post("/cash-close", { preHandler: requirePermission("cashclose.perform"), schema: { tags, summary: "Close a counter for a day (expected vs counted)", headers, body: CashCloseInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.cashClose(req, requireAuth(req), req.body)) });
  app.get("/export", {
    preHandler: requirePermission("cashclose.perform"),
    schema: { tags, summary: "Payments and refunds as CSV", headers, querystring: ExportQuery, response: { 200: z.string().describe("text/csv"), ...errors } },
    handler: async (req, reply) => reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", `attachment; filename="payments-${req.query.from}-${req.query.to}.csv"`).send(await s.exportCsv(req, req.query)),
  });
};

export const paymentRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.billing;
  const tags = ["payments"];
  app.post("/intents", { preHandler: requireSignedIn, schema: { tags, summary: "Start an online payment for a bill (patient or staff)", headers, body: CreateIntent, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.createIntent(req, requireAuth(req), req.body.billId)) });
  app.get("/intents/:id", { preHandler: requireSignedIn, schema: { tags, summary: "Payment status (paid only after the gateway webhook)", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.getIntent(requireAuth(req), req.params.id) });
  app.post("/mock/:id/complete", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "DEV/DEMO ONLY (mock provider): pay or fail an intent through the signed webhook path", headers, params: IdParam, body: z.object({ outcome: z.enum(["captured", "failed"]).default("captured"), method: z.enum(["upi", "card", "netbanking"]).default("upi") }).strict(), response: { 200: AnyRecord, ...errors } },
    handler: async (req) => s.mockComplete(requireAuth(req), req.params.id, req.body.outcome, req.body.method),
  });

  // Gateway webhooks need the raw body for the signature, so this scope parses JSON as a Buffer.
  await app.register(async (hooks) => {
    hooks.addContentTypeParser("application/json", { parseAs: "buffer", bodyLimit: 256 * 1024 }, (_req, body, done) => done(null, body));
    const handle = async (req: FastifyRequest) => {
      const sigHeader = req.headers["x-razorpay-signature"];
      const eventId = req.headers["x-razorpay-event-id"];
      return s.webhook(req, req.body as Buffer, typeof sigHeader === "string" ? sigHeader : undefined, typeof eventId === "string" ? eventId : undefined);
    };
    const schema = { tags, summary: "Gateway webhook (HMAC-SHA256 of the raw body in X-Razorpay-Signature; replays are ignored)", response: { 200: AnyRecord, 400: ErrorResponse, 401: ErrorResponse } };
    hooks.post("/webhooks/razorpay", { config: { rateLimit: { max: 600, timeWindow: "1 minute" } }, schema }, handle);
    hooks.post("/webhooks/mock", { config: { rateLimit: { max: 600, timeWindow: "1 minute" } }, schema }, handle);
  });
};

const CART_COOKIE = "nmh_cart";
/** The anonymous cart's session key: SHA-256 of a random httpOnly cookie (minted on first add). */
function cartSession(deps: Deps, req: FastifyRequest, reply: FastifyReply | null): string | null {
  let raw = req.cookies[CART_COOKIE];
  if (!raw && reply) {
    raw = randomBytes(24).toString("base64url");
    reply.setCookie(CART_COOKIE, raw, { httpOnly: true, sameSite: "lax", secure: deps.config.cookieSecure, path: "/v1/stores", maxAge: 30 * 24 * 3600, ...(deps.config.cookieDomain ? { domain: deps.config.cookieDomain } : {}) });
  }
  return raw ? createHash("sha256").update(raw).digest("hex") : null;
}

export const storeRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.stores;
  const tags = ["stores"];
  const optHeaders = z.object({ "x-nmh-portal": z.string().optional() }).passthrough();
  app.get("/:kind/cart", { schema: { tags, summary: "The cart (signed-in account, or this browser's anonymous cart)", headers: optHeaders, params: StoreKindParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.get(req.auth, cartSession(app.deps, req, null), req.params.kind) });
  app.post("/:kind/cart/items", {
    schema: { tags, summary: "Add to the cart", headers: optHeaders, params: StoreKindParam, body: CartItemInput, response: { 200: AnyRecord, ...errors } },
    handler: async (req, reply) => s.addItem(req.auth, req.auth ? cartSession(app.deps, req, null) : cartSession(app.deps, req, reply), req.params.kind, req.body),
  });
  app.patch("/:kind/cart/items/:id", { schema: { tags, summary: "Set a cart line's quantity (tests stay at 1)", headers: optHeaders, params: StoreKindParam.merge(IdParam), body: CartQtyInput, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.setQty(req.auth, cartSession(app.deps, req, null), req.params.kind, req.params.id, req.body.qty) });
  app.get("/lab/slots", { schema: { tags, summary: "Book Test collection times for one IST day, with places left (public)", querystring: LabSlotQuery, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.labSlots(req.query.date) });
  app.delete("/:kind/cart/items/:id", { schema: { tags, summary: "Remove from the cart", headers: optHeaders, params: StoreKindParam.merge(IdParam), response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.removeItem(req.auth, cartSession(app.deps, req, null), req.params.kind, req.params.id) });
  app.post("/:kind/checkout", { preHandler: requireSignedIn, schema: { tags, summary: "Check out (online: returns the payment intent; counter: pay at the hospital)", headers, params: StoreKindParam, body: Checkout, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.checkout(req, requireAuth(req), req.params.kind, req.body)) });
  app.get("/orders/:id", { preHandler: requireSignedIn, schema: { tags, summary: "Order tracking", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.track(requireAuth(req), req.params.id) });
};
