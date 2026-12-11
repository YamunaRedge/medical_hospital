import { expect, test } from "@playwright/test";
import { PAGES, quietPopup } from "./helpers";

test.beforeEach(async ({ context }) => quietPopup(context));

test("header hides on scroll down and comes back on scroll up", async ({ page }) => {
  await page.goto("/te");
  const header = page.getByTestId("site-header");
  await expect(header).toHaveAttribute("data-hidden", "false");
  // Under load the first wheel can land before hydration attaches the scroll listener: scroll again until it reacts.
  await expect(async () => {
    await page.mouse.wheel(0, 600);
    await expect(header).toHaveAttribute("data-hidden", "true", { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  expect((await header.boundingBox())!.y).toBeLessThan(0); // moved out of view
  await page.mouse.wheel(0, -400);
  await expect(header).toHaveAttribute("data-hidden", "false");
  await expect.poll(async () => (await header.boundingBox())!.y).toBeGreaterThanOrEqual(-1);
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the menu lists every page, and the bottom bar has the five one-tap actions", async ({ page }) => {
    await page.goto("/te");
    await page.getByTestId("menu-button").click();
    const menu = page.getByTestId("mobile-menu");
    await expect(menu).toBeVisible();
    for (const [, full] of Object.entries(PAGES)) {
      const path = full.split("?")[0]!; // a sample query (search) is not part of the page's link
      if (path.includes("/", 1)) continue; // detail pages are reached from their lists
      await expect(menu.locator(`a[href="/te${path}"]`), `menu link ${path || "/"}`).toHaveCount(1);
    }
    // The menu is modal (the page behind it is hidden from assistive tech); close it first.
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    const bar = page.getByTestId("mobile-bar");
    await expect(bar).toBeVisible();
    await expect(bar.locator("a[href^='tel:']")).toHaveCount(1);
    await expect(bar.locator("a[href^='https://wa.me/']")).toHaveCount(1);
    await expect(bar.locator("a[href*='maps']")).toHaveCount(1);
    await expect(bar.locator("a[href='/te/emergency']")).toHaveCount(1);
    await expect(bar.getByRole("button")).toHaveCount(1); // Book
  });
});

test("language switch keeps the same page and scroll position, with no layout jump", async ({ page }) => {
  await page.goto(`/te${PAGES.doctor}`);
  const measure = () =>
    page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { strip: r("[data-testid=lang-switch]").height, header: r("[data-testid=site-header]").height, mainTop: r("#main").top + window.scrollY, h1Left: r("h1").left, scroll: window.scrollY };
    });
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.waitForTimeout(300);
  const te = await measure();
  // Click the switch where the reader is (no scroll to the top first): the position must be kept.
  await page.evaluate(() => (document.querySelector("[data-testid=lang-switch]") as HTMLElement).click());
  await expect(page).toHaveURL(new RegExp(`/en${PAGES.doctor}$`));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.waitForTimeout(500);
  const en = await measure();
  expect(Math.abs(en.scroll - te.scroll)).toBeLessThanOrEqual(2);
  expect(Math.abs(en.header - te.header)).toBeLessThanOrEqual(1);
  expect(Math.abs(en.strip - te.strip)).toBeLessThanOrEqual(1);
  expect(Math.abs(en.mainTop - te.mainTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(en.h1Left - te.h1Left)).toBeLessThanOrEqual(1);
  // And back: same page again, in Telugu.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId("lang-switch").click();
  await expect(page).toHaveURL(new RegExp(`/te${PAGES.doctor}$`));
});

test("query strings survive the language switch (filters stay applied)", async ({ page }) => {
  await page.goto("/te/doctors?department=cardiology&sort=experience");
  await page.getByTestId("lang-switch").click();
  await expect(page).toHaveURL(/\/en\/doctors\?department=cardiology&sort=experience$/);
});
