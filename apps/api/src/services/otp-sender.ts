/**
 * Sends a login code. OTPs bypass the outbox and the queue on purpose: anything queued is
 * stored, and the code must only exist as an HMAC at rest. The Message row keeps a masked body
 * for the notification log.
 */
import { renderTemplate } from "@nmh/notify";
import type { Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { DEFAULT_TEMPLATES } from "./templates.ts";

export async function sendOtpMessage(deps: Deps, args: { mobile: string; code: string; minutes: number; otpId: string }): Promise<void> {
  const channel = "sms" as const;
  const tpl =
    (await deps.db.notificationTemplate.findFirst({ where: { key: "auth.otp", channel, active: true } })) ??
    DEFAULT_TEMPLATES.find((t) => t.key === "auth.otp" && t.channel === channel)!;
  const locale = "te" as const; // Telugu first; the template carries the English line too
  const body = renderTemplate(tpl.te, { code: args.code, minutes: args.minutes });
  const masked = renderTemplate(tpl.te, { code: "••••••", minutes: args.minutes });
  const msg = await deps.db.message.create({
    data: { channel, templateKey: "auth.otp", toAddress: args.mobile, locale, body: masked, status: "queued", sourceEventId: `otp:${args.otpId}` },
    select: { id: true },
  });
  try {
    const r = await deps.adapters.for(channel).send({ channel, to: args.mobile, body, locale, templateKey: "auth.otp", providerTemplateId: (tpl as { providerTemplateId?: string | null }).providerTemplateId ?? null });
    await deps.db.message.update({ where: { id: msg.id }, data: { status: "sent", providerId: r.providerId, sentAt: deps.now(), attempts: 1 } });
  } catch (err) {
    await deps.db.message.update({ where: { id: msg.id }, data: { status: "failed", attempts: 1, lastError: String((err as Error).message ?? err).slice(0, 300) } });
    throw new ApiError("not_ready", "Could not send the code right now. Please try again.");
  }
}
