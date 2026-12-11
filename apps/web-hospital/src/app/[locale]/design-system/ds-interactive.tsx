"use client";

import { toast } from "sonner";
import { Button } from "@nmh/ui/components/button";
import { Toaster } from "@nmh/ui/components/sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@nmh/ui/components/sheet";

export function DsInteractive({ sheetLabel, toastLabel, toastText }: { sheetLabel: string; toastLabel: string; toastText: string }) {
  return (
    <div className="flex flex-wrap gap-3 lg:col-span-3">
      <Toaster position="top-center" />
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" className="h-12">
            {sheetLabel}
          </Button>
        </SheetTrigger>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Sheet</SheetTitle>
            <SheetDescription>{toastText}</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>
      <Button className="h-12" onClick={() => toast.success(toastText)}>
        {toastLabel}
      </Button>
    </div>
  );
}
