import { expect, test } from "@playwright/test";
import { PAGES, quietPopup } from "./helpers";

/** Every page renders REAL API data in Telugu and English (names from the seeded catalogue, not placeholders). */
const API = process.env.API_URL ?? "http://localhost:4000";
const api = async <T>(p: string): Promise<T> => (await (await fetch(`${API}${p}`, { headers: { "x-nmh-portal": "web_hospital" } })).json()) as T;

test.beforeEach(async ({ context }) => quietPopup(context));

for (const locale of ["te", "en"] as const) {
  test(`pages show API data (${locale})`, async ({ page }) => {
    const n = (r: { nameTe: string; nameEn: string }) => (locale === "en" ? r.nameEn : r.nameTe);
    const doctors = (await api<{ items: { id: string; slug: string; nameTe: string; nameEn: string; featured: boolean }[] }>("/v1/public/doctors")).items;
    const depts = (await api<{ items: { slug: string; nameTe: string; nameEn: string; featured: boolean; hodDoctorId: string | null }[] }>("/v1/public/departments")).items;
    const svc = await api<{ nameTe: string; nameEn: string }>("/v1/public/services/angiography");
    const pkg = await api<{ nameTe: string; nameEn: string; items: { labelTe: string; labelEn: string }[] }>("/v1/public/packages/health-checkup");
    const opd = (await api<{ items: { doctor: { nameTe: string; nameEn: string } }[] }>("/v1/public/opd/today")).items;
    const doc = doctors.find((d) => d.slug === "dr-s-venkata-rao")!;

    const checks: [string, string[]][] = [
      // Home (redesigned) shows the Heads of Department carousel: the first featured department that has a head.
      [PAGES.home, [n(doctors.find((d) => d.id === depts.find((x) => x.featured && x.hodDoctorId)!.hodDoctorId)!), n(depts[0]!)]],
      [PAGES.doctors, [n(doctors[0]!), n(doctors[doctors.length - 1]!)]],
      [PAGES.doctor, [n(doc)]],
      [PAGES.departments, depts.slice(0, 3).map(n)],
      [PAGES.department, [n(depts.find((d) => d.slug === "cardiology")!)]],
      [PAGES.services, [n(svc)]],
      [PAGES.service, [n(svc)]],
      [PAGES.packages, [n(pkg)]],
      [PAGES.package, [n(pkg), locale === "en" ? pkg.items[0]!.labelEn : pkg.items[0]!.labelTe]],
      [PAGES.opd, opd.slice(0, 2).map((o) => n(o.doctor))],
      [PAGES.queue, [n(depts[0]!)]],
    ];
    for (const [path, texts] of checks) {
      await page.goto(`/${locale}${path}`);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      for (const t of texts) await expect(page.locator("main").getByText(t, { exact: false }).first(), `${locale}${path}: "${t}"`).toBeAttached();
    }
    // Static pages carry their translated headings.
    await page.goto(`/${locale}${PAGES.emergency}`);
    await expect(page.locator("h1")).toHaveText(locale === "en" ? "Emergency & trauma" : "అత్యవసర & ట్రామా విభాగం");
    await page.goto(`/${locale}${PAGES.ambulance}`);
    await expect(page.locator("h1")).toHaveText(locale === "en" ? "Request an ambulance" : "అంబులెన్స్ కోరండి");
  });
}

test("the queue page shows the live status from the API, and the token lookup works", async ({ page }) => {
  await page.goto(`/en${PAGES.queue}`);
  await expect(page.getByTestId("now-serving")).not.toBeEmpty();
  await page.getByLabel("Your token number").fill("9999");
  await page.getByRole("button", { name: "Check my place" }).click();
  await expect(page.getByTestId("queue-live").getByRole("alert")).toContainText("No token with this number today");
});

test("an ambulance request reaches the API and can be tracked", async ({ page }) => {
  await page.goto(`/en${PAGES.ambulance}`);
  const mobile = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  await page.getByLabel("Your name").fill("E2E Caller");
  await page.getByLabel("Mobile number").first().fill(mobile);
  await page.getByLabel("Where you are (village, street)").fill("Kavali bus stand (e2e)");
  await page.getByRole("button", { name: "Request ambulance" }).click();
  await expect(page.getByTestId("ambulance-sent")).toContainText(/Reference [A-Z0-9]+/);
  await page.getByRole("button", { name: "Check status" }).click();
  await expect(page.getByTestId("ambulance-status")).toContainText("Request received");
});
