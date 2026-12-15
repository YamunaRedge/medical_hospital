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

test("document scrollbar is hidden while page scrolling works at laptop and mobile sizes", async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/en");
    const metrics = await page.evaluate(() => {
      const scroller = document.scrollingElement as HTMLElement;
      const style = getComputedStyle(scroller);
      return {
        tag: scroller.tagName,
        className: scroller.className,
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        scrollbarWidth: style.scrollbarWidth,
        webkitScrollbarDisplay: getComputedStyle(scroller, "::-webkit-scrollbar").display,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(metrics.tag).toBe("HTML");
    expect(metrics.className).toContain("no-scrollbar");
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.scrollbarWidth).toBe("none");
    expect(metrics.webkitScrollbarDisplay).toBe("none");
    expect(metrics.horizontalOverflow).toBe(false);
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 240);
    await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollTop)).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo(0, 0));
  }
});

test("short desktop viewports keep every quick link reachable without a scrollbar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 320 });
  await page.goto("/te");
  const rail = page.getByRole("navigation", { name: "Quick links" });
  await expect(rail).toBeVisible();
  const metrics = await rail.evaluate((el) => {
    const style = getComputedStyle(el);
    const firstLink = el.querySelector("a")!;
    return {
      overflowY: style.overflowY,
      scrollbarWidth: style.scrollbarWidth,
      webkitScrollbarDisplay: getComputedStyle(el, "::-webkit-scrollbar").display,
      maxHeight: style.maxHeight,
      gap: style.rowGap,
      buttonHeight: getComputedStyle(firstLink).height,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    };
  });
  expect(metrics).toMatchObject({ overflowY: "auto", scrollbarWidth: "none", webkitScrollbarDisplay: "none", maxHeight: "200px", gap: "8px", buttonHeight: "40px" });
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  const lastLink = rail.getByRole("link").last();
  await lastLink.scrollIntoViewIfNeeded();
  await expect(lastLink).toBeInViewport();
  expect(await rail.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the menu lists every page, and the bottom bar has the five one-tap actions", async ({ page }) => {
    await page.goto("/te");
    await page.getByTestId("menu-button").click();
    const menu = page.getByTestId("mobile-menu");
    await expect(menu).toBeVisible();
    const scrollStyle = await menu.evaluate((el) => {
      const style = getComputedStyle(el);
      return { overflowY: style.overflowY, scrollbarWidth: style.scrollbarWidth, webkitScrollbarDisplay: getComputedStyle(el, "::-webkit-scrollbar").display };
    });
    expect(scrollStyle).toEqual({ overflowY: "auto", scrollbarWidth: "none", webkitScrollbarDisplay: "none" });
    const menuDimensions = await menu.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    expect(menuDimensions.scrollHeight).toBeGreaterThan(menuDimensions.clientHeight);
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 720, id: 1 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200, y: 480, id: 1 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200, y: 240, id: 1 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => menu.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await touch.detach();
    const lastLink = menu.getByRole("navigation").getByRole("link").last();
    await lastLink.scrollIntoViewIfNeeded();
    await expect(lastLink).toBeInViewport();
    await expect.poll(() => menu.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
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
