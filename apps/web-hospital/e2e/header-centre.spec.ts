import { expect, test } from "@playwright/test";
import { quietPopup } from "./helpers";

/** Header (owner's choice, 2026-11-14): Doctors, Departments, logo, Treatments, Patients, centred; no Book or Emergency button. */
const SHOTS = "../../docs/screens/header";
test.beforeEach(async ({ context }) => quietPopup(context));

for (const w of [1280, 1440] as const) {
  for (const locale of ["en", "te"] as const) {
    for (const path of ["", "/doctors"]) {
      test(`centred header with the logo in the middle at ${w}px (${locale}${path || " home"})`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: 800 });
        await page.goto(`/${locale}${path}`);
        const header = page.getByTestId("site-header");
        const items = header.locator('nav[aria-label="Main"] > ul > li');
        await expect(items).toHaveCount(5);
        const hrefs = await items.evaluateAll((lis) => lis.map((li) => (li.querySelector("a")?.getAttribute("href") ?? li.textContent?.trim()) || ""));
        expect(hrefs[2]).toBe(`/${locale}`); // the logo
        expect(hrefs[3]).toBe(`/${locale}/services`);
        await expect(header.getByTestId("header-logo")).toBeVisible();
        await expect(header.getByTestId("header-book")).toHaveCount(0);
        await expect(header.locator(`a[href="/${locale}/emergency"]`)).toHaveCount(0);
        await expect(header.locator(`a[href="/${locale}/packages"]`)).toHaveCount(0);
        // The logo sits in the middle of the page (within 40px), and the group does not touch the icons.
        const logo = (await header.getByTestId("header-logo").boundingBox())!;
        const navBox = (await header.locator('nav[aria-label="Main"]').boundingBox())!;
        const icons = (await header.locator("button[aria-controls=header-search]").boundingBox())!;
        expect(Math.abs(navBox.x + navBox.width / 2 - w / 2), "menu centred").toBeLessThanOrEqual(2);
        expect(Math.abs(logo.x + logo.width / 2 - w / 2), "logo near the centre").toBeLessThanOrEqual(40);
        expect(navBox.x + navBox.width, "menu ends before the icons").toBeLessThanOrEqual(icons.x);
        await header.screenshot({ path: `${SHOTS}/header-${locale}-${w}${path.replace("/", "-")}.png` });
      });
    }
  }
}

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("logo left, menu button right, no Emergency button", async ({ page }) => {
    await page.goto("/te/doctors");
    const header = page.getByTestId("site-header");
    await expect(header.getByRole("link", { name: "నారాయణ హాస్పిటల్" })).toBeVisible();
    await expect(header.getByTestId("menu-button")).toBeVisible();
    await expect(header.locator('a[href="/te/emergency"]')).toHaveCount(0);
    await header.screenshot({ path: `${SHOTS}/header-te-390.png` });
  });
});
