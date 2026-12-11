"use client";

import { useEffect, useRef, useState } from "react";
import { NextIntlClientProvider, useTranslations, type AbstractIntlMessages } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@nmh/ui/components/dialog";
import type { BookDetail } from "@nmh/ui/shell/types";
import { track } from "@/lib/analytics";
import { BookingFlow } from "./booking-flow";
import { popupFlag } from "./popup-flag";

/**
 * The site-wide booking dialog (BUILD_PROMPT 5), loaded on demand by BookingHost: opened by any
 * Book button, or ONCE by itself 15 s after the first visit. After it is closed or submitted it
 * never auto-opens again (the flag is set the moment it auto-opens).
 */
export function BookingDialog({ request, locale, messages }: { request: { detail: BookDetail; auto: boolean; n: number }; locale: string; messages: Record<string, unknown> }) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages as AbstractIntlMessages} timeZone="Asia/Kolkata">
      <Inner request={request} />
    </NextIntlClientProvider>
  );
}

function Inner({ request }: { request: { detail: BookDetail; auto: boolean; n: number } }) {
  const t = useTranslations("booking");
  const [open, setOpen] = useState(true);
  const auto = useRef(request.auto);

  useEffect(() => {
    auto.current = request.auto;
    setOpen(true);
    if (request.auto) {
      popupFlag.set("shown");
      track("popup_shown", {});
    } else track("book_open", { trigger: "button" });
  }, [request]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          if (popupFlag.get() !== "submitted") popupFlag.set("closed");
          if (auto.current) track("popup_closed", {});
        }
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[640px]" data-testid="booking-dialog" data-auto={request.auto ? "true" : "false"}>
        <DialogHeader>
          <DialogTitle className="text-h2 text-navy">{t("title")}</DialogTitle>
          <DialogDescription className="text-body">{t("sub")}</DialogDescription>
        </DialogHeader>
        <BookingFlow key={request.n} initial={request.detail} onDone={() => popupFlag.set("submitted")} />
      </DialogContent>
    </Dialog>
  );
}
