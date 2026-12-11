import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";
import { POPUP_FLAG } from "./helpers";

/**
 * Analytics consent bar (ASSUMPTIONS 38): asked once; "Yes" stores nmh_consent=analytics (GA4 may send),
 * "No" stores nmh_consent=essential; either way the bar is gone on the next page. These tests do NOT
 * pre-answer it (unlike quietPopup), and check it does not break the phone layout or accessibility.
 */
const consentOf = async (ctx: BrowserContext) => (await ctx.cookies()).find((c) => c.name === "nmh_consent")?.value;

test.beforeEach(async ({ context }) => {
  // Only the booking popup is pre-answered: the consent question must show.
  await context.addInitScript((k) => localStorage.setItem(k, "closed"), POPUP_FLAG);
});

test("the bar asks once; 'Yes' stores analytics consent and it does not come back", async ({ page, context }) => {
  await page.goto("/en/about");
  const bar = page.getByTestId("consent-bar");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/en/privacy");
  await bar.getByRole("button", { name: "Yes, allow" }).click();
  await expect(bar).toBeHidden();
  expect(await consentOf(context)).toBe("analytics");
  await page.goto("/en/contact");
  await expect(page.getByTestId("consent-bar")).toHaveCount(0);
});

test("'No' stores essential only, in Telugu too", async ({ page, context }) => {
  await page.goto("/te/about");
  const bar = page.getByTestId("consent-bar");
  await expect(bar).toBeVisible();
  await bar.getByRole("button").nth(1).click();
  await expect(bar).toBeHidden();
  expect(await consentOf(context)).toBe("essential");
  await page.reload();
  await expect(page.getByTestId("consent-bar")).toHaveCount(0);
});

for (const width of [360, 390, 1280]) {
  test(`with the bar showing at ${width}px: no horizontal overflow, axe clean, mobile bar not covered`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/te");
    await expect(page.getByTestId("consent-bar")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const r = await new AxeBuilder({ page }).include('[data-testid="consent-bar"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    // On phones the bar sits above the bottom action bar, never over it.
    const bars = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="consent-bar"]')!.getBoundingClientRect();
      const m = document.querySelector('[data-testid="mobile-bar"]')?.getBoundingClientRect();
      return { consentBottom: c.bottom, mobileTop: m && m.height > 0 ? m.top : null };
    });
    if (bars.mobileTop !== null) expect(bars.consentBottom).toBeLessThanOrEqual(bars.mobileTop + 1);
  });
}
