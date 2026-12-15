"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import QRCode from "qrcode";
import { CalendarPlus, MessageCircle, RotateCcw } from "lucide-react";
import { BookingFlow, type BookingResult } from "./booking-flow";
import { popupFlag } from "./popup-flag";

const ics = (r: BookingResult) => {
  const start = new Date(r.slotStart);
  const end = new Date(start.getTime() + 15 * 60_000);
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Narayana Hospital//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${r.referenceCode}@narayana-hospital`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(start)}`,
    `DTEND:${f(end)}`,
    `SUMMARY:Narayana Hospital - ${r.doctorName} (${r.referenceCode})`,
    "LOCATION:Narayana Hospital\\, Nellore",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
};

/** Full booking page: the stepper, then the confirmation with reference, QR, calendar and WhatsApp (5.6). */
export function BookPageClient({ initial, portalHref }: { initial: { departmentId?: string; doctorId?: string }; portalHref: string | null }) {
  const t = useTranslations("book");
  const locale = useLocale();
  const [done, setDone] = useState<BookingResult | null>(null);
  const [qr, setQr] = useState("");
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (done) QRCode.toDataURL(`NMH-APPT:${done.referenceCode}`, { margin: 1, width: 220, color: { dark: "#011C36", light: "#FFFFFF" } }).then(setQr).catch(() => setQr(""));
  }, [done]);

  const when = done ? new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" }).format(new Date(done.slotStart)) : "";
  return (
    <div className="space-y-6">
      <BookingFlow
        key={key}
        initial={initial}
        variant="page"
        onDone={(r) => {
          popupFlag.set("submitted"); // booked here: the popup never asks again
          setDone(r);
        }}
      />
      {done ? (
        <div className="grid gap-6 rounded-panel bg-white p-6 ring-1 ring-line md:grid-cols-[220px_minmax(0,1fr)]">
          {qr ? <img src={qr} alt={`QR ${done.referenceCode}`} width={220} height={220} className="mx-auto rounded-base ring-1 ring-line" /> : <div className="size-[220px]" />}
          <div className="space-y-3">
            <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("qr")}</p>
            <p className="text-display font-bold leading-none tracking-wider text-navy">{done.referenceCode}</p>
            <p className="text-body">
              {done.doctorName} · {when}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics(done))}`}
                download={`appointment-${done.referenceCode}.ics`}
                className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base border border-navy px-5 text-body font-semibold text-navy hover:bg-soft"
              >
                <CalendarPlus className="size-5" aria-hidden />
                {t("calendar")}
              </a>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${done.referenceCode} · ${done.doctorName} · ${when}`)}`}
                target="_blank"
                rel="noopener"
                className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base bg-whatsapp px-5 text-body font-semibold text-white"
              >
                <MessageCircle className="size-5" aria-hidden />
                {t("whatsappShare")}
              </a>
              <button
                type="button"
                onClick={() => {
                  setDone(null);
                  setKey((k) => k + 1);
                }}
                className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base px-5 text-body font-semibold text-navy hover:bg-soft"
              >
                <RotateCcw className="size-5" aria-hidden />
                {t("another")}
              </button>
            </div>
            {portalHref ? (
              <p className="text-small text-muted-foreground">
                {t("manage")}{" "}
                <a href={portalHref} className="font-semibold text-navy underline underline-offset-4">
                  {t("manageLink")}
                </a>
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
