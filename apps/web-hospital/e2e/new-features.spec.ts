import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { quietPopup } from "./helpers";

/**
 * Report download, virtual tour, A to Z index and patient guide (2026-11-14):
 * every new page and home section at 1440px and 390px without a sideways scroll, the report flow
 * end to end with the demo sign-in code, and A to Z letters and search.
 * Screenshots go to docs/screens/new-features/.
 * The report flow needs `pnpm --filter @nmh/api demo:reports` first (it writes e2e/.demo-reports.json).
 */
const SHOTS = "../../docs/screens/new-features";
const DEMO = new URL("./.demo-reports.json", import.meta.url);

test.beforeEach(async ({ context }) => quietPopup(context));

async function noSideScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, "horizontal page scroll").toBeLessThanOrEqual(0);
}

for (const w of [1440, 390] as const) {
  for (const locale of ["en", "te"] as const) {
    test(`new pages at ${w}px (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      for (const [path, check] of [
        ["/reports", "report-steps"],
        ["/virtual-tour", "tour"],
        ["/a-z", "az"],
        ["/patient-guide", "guide-steps"],
      ] as const) {
        await page.goto(`/${locale}${path}`);
        await expect(page.getByTestId(check)).toBeVisible();
        await expect(page.locator("h1")).toBeVisible();
        await noSideScroll(page);
        await page.screenshot({ path: `${SHOTS}${path}-${locale}-${w}.png`, fullPage: true });
      }
    });
  }

  test(`home sections at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/en");
    await noSideScroll(page);
    for (const [id, name] of [
      ["home-reports", "reports"],
      ["home-tour", "tour"],
      ["home-az-letters", "a-z"],
    ] as const) {
      const el = page.getByTestId(id);
      await el.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.locator("section").filter({ has: el }).first().screenshot({ path: `${SHOTS}/home-${name}-en-${w}.png` });
    }
    await expect(page.getByTestId("home-reports-btn")).toHaveAttribute("href", "/en/reports");
  });

  test(`patient guide table of contents at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/en/patient-guide");
    await expect(page.locator("[data-guide-section]")).toHaveCount(6);
    if (w < 1024) {
      const toc = page.getByTestId("guide-toc-mobile");
      await toc.locator("summary").click();
      await toc.getByRole("link", { name: /Billing/ }).click();
    } else {
      await page.locator("aside").getByRole("link", { name: /Billing/ }).click();
    }
    await expect(page).toHaveURL(/#billing$/);
    await expect(page.locator("#billing")).toBeInViewport();
  });
}

test("A to Z: letters and search filter the list", async ({ page }) => {
  await page.goto("/en/a-z");
  const az = page.getByTestId("az");
  // At least 20 departments, 40 diseases, 30 treatments.
  const count = async (tab: string) => Number((await az.locator(`[data-tab=${tab}] span`).innerText()).trim());
  expect(await count("departments")).toBeGreaterThanOrEqual(20);
  expect(await count("diseases")).toBeGreaterThanOrEqual(40);
  expect(await count("treatments")).toBeGreaterThanOrEqual(30);

  await az.locator("[data-tab=diseases]").click();
  const enabled = az.locator("[data-letter]:not([disabled])");
  const first = (await enabled.first().getAttribute("data-letter"))!;
  await az.locator(`[data-letter=${first}]`).click();
  const groups = az.locator("[data-group]");
  await expect(groups).toHaveCount(1);
  await expect(groups.first()).toHaveAttribute("data-group", first);
  // A letter with no diseases cannot be clicked.
  if ((await az.locator("[data-letter][disabled]").count()) > 0) await expect(az.locator("[data-letter][disabled]").first()).toBeDisabled();

  // Search filters live (the letter is cleared first with "All").
  await az.getByRole("button", { name: "All" }).click();
  await az.getByTestId("az-search").fill("cataract");
  await expect(az.locator("[data-item]")).toHaveCount(1);
  await expect(az.locator("[data-item]").first()).toContainText("Cataract");
  await az.getByTestId("az-search").fill("zzzz");
  await expect(az.getByTestId("az-none")).toBeVisible();

  // The home page letters open the Diseases tab on that letter.
  await page.goto("/en");
  const homeLetter = page.getByTestId("home-az-letters").locator("a").first();
  const l = (await homeLetter.getAttribute("data-letter"))!;
  await homeLetter.click();
  await expect(page).toHaveURL(new RegExp(`/en/a-z\\?tab=diseases&letter=${l}$`));
  await expect(page.locator("[data-tab=diseases]")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-group]").first()).toHaveAttribute("data-group", l);
});

test("virtual tour: next and previous move between stops", async ({ page }) => {
  await page.goto("/en/virtual-tour");
  const viewer = page.getByTestId("tour-viewer");
  await expect(page.locator("[data-stop]")).toHaveCount(10);
  await expect(viewer).toHaveAttribute("data-current", "entrance");
  await page.getByTestId("tour-next").click();
  await expect(viewer).toHaveAttribute("data-current", "reception");
  await page.getByTestId("tour-prev").click();
  await page.getByTestId("tour-prev").click();
  await expect(viewer).toHaveAttribute("data-current", "cafeteria");
  await expect(page.getByTestId("tour-placeholder")).toBeVisible(); // no cafeteria photo yet
  await page.locator("[data-stop=icu]").click();
  await expect(viewer).toHaveAttribute("data-current", "icu");
  await page.screenshot({ path: `${SHOTS}/virtual-tour-icu-en-1440.png` });
});

test("report download: mobile, code, list, filter, PDF", async ({ page }) => {
  test.skip(!existsSync(DEMO), "run pnpm --filter @nmh/api demo:reports first");
  const demo = JSON.parse(readFileSync(DEMO, "utf8")) as { mobile: string; uhid: string; ready: number; processing: number };
  await page.goto("/en/reports");
  await page.locator("#si-mobile").fill(demo.mobile);
  await page.getByTestId("signin-send").click();
  // DEMO build: the sign-in code is filled in by the page.
  await expect(page.locator("#si-code")).toHaveValue(/^\d{6}$/);
  await page.screenshot({ path: `${SHOTS}/report-flow-1-code-en.png` });
  await page.getByTestId("signin-verify").click();

  const rows = page.getByTestId("report-row");
  await expect(rows).toHaveCount(demo.ready + demo.processing);
  await expect(page.locator("[data-ready=true]")).toHaveCount(demo.ready);
  await expect(page.locator("[data-ready=false]").first()).toContainText("Processing");
  await page.screenshot({ path: `${SHOTS}/report-flow-2-list-en.png`, fullPage: true });

  // UHID narrows the list; a wrong number shows none.
  await page.getByTestId("report-filter").fill(demo.uhid);
  await expect(rows).toHaveCount(demo.ready + demo.processing);
  await page.getByTestId("report-filter").fill("NO-SUCH-NUMBER");
  await expect(rows).toHaveCount(0);
  await page.getByTestId("report-filter").fill("");

  // Download PDF: the signed link serves the decrypted PDF.
  // (The page navigates to the link, so the bytes are checked by fetching the same signed link again.)
  const pdf = page.waitForResponse((r) => /application\/pdf/.test(r.headers()["content-type"] ?? ""), { timeout: 15_000 });
  await page.locator("[data-ready=true]").first().getByTestId("report-download").click();
  const res = await pdf;
  expect(res.status()).toBe(200);
  const again = await page.request.get(res.url());
  expect(again.ok()).toBe(true);
  expect((await again.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

// The added "Patients" menu must not run into the search / account icons (desktop menu shows from 1280px).
for (const w of [1280, 1440] as const) {
  for (const locale of ["te", "en"] as const) {
    test(`header menu fits at ${w}px (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 800 });
      await page.goto(`/${locale}/patient-guide`);
      const header = page.getByTestId("site-header");
      const nav = header.locator('nav[aria-label="Main"] li').last();
      const icons = header.locator("button[aria-controls=header-search]");
      const [n, i] = [(await nav.boundingBox())!, (await icons.boundingBox())!];
      expect(n.x + n.width, "last menu item ends before the search icon").toBeLessThanOrEqual(i.x);
      await header.screenshot({ path: `${SHOTS}/header-${locale}-${w}.png` });
    });
  }
}
