import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@nmh/ui/components/accordion";
import { Button } from "@nmh/ui/components/button";
import { Input } from "@nmh/ui/components/input";
import { Label } from "@nmh/ui/components/label";
import { Skeleton } from "@nmh/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@nmh/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@nmh/ui/components/tabs";
import { colors, type as typeScale } from "@nmh/ui/tokens";
import { BookButton, CallButton, EmergencyButton, WhatsAppButton } from "@/components/actions";
import { Band, PageHead, Panel, SectionHead } from "@/components/sections";
import { DsInteractive } from "./ds-interactive";

/** Not linked publicly and not indexed (BUILD_PROMPT 10.3). */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DesignSystem({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, ta, tc, tb, th] = await Promise.all([getTranslations("ds"), getTranslations("actions"), getTranslations("common"), getTranslations("booking"), getTranslations("home")]);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: t("title") }]} title={t("title")} summary={t("sub")} />
      <Band labelledBy="ds-colours">
        <h2 id="ds-colours" className="text-h2 font-bold">
          Colours
        </h2>
        <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6">
          {Object.entries(colors).map(([k, v]) => (
            <li key={k} className="overflow-hidden rounded-base ring-1 ring-line">
              <div className="h-20" style={{ background: v }} />
              <p className="bg-white px-3 py-2 text-small">
                <strong>{k}</strong> {v}
              </p>
            </li>
          ))}
        </ul>
      </Band>
      <Band tone="soft" labelledBy="ds-type">
        <h2 id="ds-type" className="text-h2 font-bold">
          Typography
        </h2>
        <div className="mt-6 space-y-4">
          <p className="text-display font-bold">Display {typeScale.display}px · {th("heroTitle")}</p>
          <p className="text-h1 font-bold">H1 {typeScale.h1}px · {th("collegeTitle")}</p>
          <p className="text-h2 font-bold">H2 {typeScale.h2}px · {th("bookTestTitle")}</p>
          <p className="text-h3 font-bold">H3 {typeScale.h3}px · {th("emergencyTitle")}</p>
          <p className="text-body">Body {typeScale.body}px · {th("heroSub", { departments: 25, doctors: 60 })}</p>
          <p className="text-small text-muted-foreground">Small {typeScale.small}px · {tc("disclaimer")}</p>
          <SectionHead a={th("departmentsTitleA")} b={th("departmentsTitleB")} lead={th("departmentsLead")} />
        </div>
      </Band>
      <Band labelledBy="ds-buttons">
        <h2 id="ds-buttons" className="text-h2 font-bold">
          Buttons
        </h2>
        <div className="mt-6 flex flex-wrap gap-3">
          <BookButton label={ta("book")} />
          <CallButton label={ta("call")} href="tel:108" t="primary" className="border border-navy bg-white text-navy" />
          <WhatsAppButton label={ta("whatsapp")} href="https://wa.me/" />
          <EmergencyButton label={ta("emergency")} href={`/${locale}/emergency`} />
          <Button className="h-12">shadcn Button</Button>
          <Button variant="outline" className="h-12">
            Outline
          </Button>
          <Button variant="secondary" className="h-12">
            Secondary
          </Button>
        </div>
      </Band>
      <Band tone="soft" labelledBy="ds-forms">
        <h2 id="ds-forms" className="text-h2 font-bold">
          Forms, tabs, accordion, table
        </h2>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Panel className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ds-name">{tb("name")}</Label>
              <Input id="ds-name" className="h-12 text-body" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ds-mob">{tb("mobile")}</Label>
              <Input id="ds-mob" inputMode="numeric" aria-invalid className="h-12 text-body" />
              <p className="text-small font-medium text-red">{tb("errMobile")}</p>
            </div>
            <ul className="d-steps w-full text-small">
              <li className="d-step d-step-primary">{tb("step1")}</li>
              <li className="d-step d-step-primary">{tb("step2")}</li>
              <li className="d-step">{tb("step3")}</li>
            </ul>
          </Panel>
          <Panel>
            <Tabs defaultValue="a">
              <TabsList>
                <TabsTrigger value="a">{tb("step1")}</TabsTrigger>
                <TabsTrigger value="b">{tb("step2")}</TabsTrigger>
              </TabsList>
              <TabsContent value="a" className="pt-4 text-body">
                {tb("sub")}
              </TabsContent>
              <TabsContent value="b" className="pt-4 text-body">
                {tb("noSlots")}
              </TabsContent>
            </Tabs>
            <Accordion type="single" collapsible className="mt-4">
              <AccordionItem value="x">
                <AccordionTrigger className="text-body">{tc("faqs")}</AccordionTrigger>
                <AccordionContent className="text-body">{tc("disclaimer")}</AccordionContent>
              </AccordionItem>
            </Accordion>
          </Panel>
          <Panel className="lg:col-span-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tc("timings")}</TableHead>
                  <TableHead>{tc("room")}</TableHead>
                  <TableHead className="text-right">{tc("fee")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[1, 2, 3].map((i) => (
                  <TableRow key={i}>
                    <TableCell>9:00 am - 1:00 pm</TableCell>
                    <TableCell>OPD-10{i}</TableCell>
                    <TableCell className="text-right">₹{i * 200}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </div>
      </Band>
      <Band labelledBy="ds-states">
        <h2 id="ds-states" className="text-h2 font-bold">
          Sheets, toasts, empty / loading / error
        </h2>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Panel className="space-y-3">
            <p className="text-small font-semibold text-muted-foreground">{tc("loading")}</p>
            <Skeleton className="h-6 w-3/4 bg-soft" />
            <Skeleton className="h-6 w-1/2 bg-soft" />
            <div className="d-skeleton h-12 w-full rounded-base bg-soft" />
          </Panel>
          <Panel>
            <p className="text-small font-semibold text-muted-foreground">Empty</p>
            <p className="mt-2 text-body">{tc("empty")}</p>
          </Panel>
          <Panel>
            <p className="text-small font-semibold text-muted-foreground">Error</p>
            <p className="mt-2 text-body text-red" role="alert">
              {tc("error")}
            </p>
          </Panel>
          <DsInteractive sheetLabel="Open sheet" toastLabel="Show toast" toastText={tb("done")} />
        </div>
      </Band>
    </>
  );
}
