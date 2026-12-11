import "server-only";
import { getTranslations } from "next-intl/server";
import type { CallbackText } from "@/components/client/callback-card";

/** Server-built labels for the home "Request a call back" card (no client i18n runtime on Home). */
export async function callbackText(locale: string): Promise<CallbackText> {
  const [t, tf] = await Promise.all([getTranslations({ locale, namespace: "features" }), getTranslations({ locale, namespace: "forms" })]);
  return {
    title: t("cbTitle"),
    lead: t("cbLead"),
    points: [t("cbPoint1"), t("cbPoint2"), t("cbPoint3")],
    time: t("cbTime"),
    topic: t("cbTopic"),
    times: { morning: t("cbTime_morning"), afternoon: t("cbTime_afternoon"), evening: t("cbTime_evening") },
    topics: { appointment: t("cbTopic_appointment"), test: t("cbTopic_test"), insurance: t("cbTopic_insurance"), opinion: t("cbTopic_opinion"), other: t("cbTopic_other") },
    submit: t("cbSubmit"),
    name: tf("name"),
    mobile: tf("mobile"),
    consent: tf("consent"),
    consentLink: tf("consentLink"),
    errName: tf("errName"),
    errMobile: tf("errMobile"),
    errConsent: tf("errConsent"),
    sending: tf("sending"),
    sent: tf("sent"),
    // Placeholders stay for the card to fill in after sending.
    sentSub: tf.raw("sentSub") as string,
    tooMany: tf("tooMany"),
    error: tf("error"),
  };
}
