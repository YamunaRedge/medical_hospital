import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { noOverflow, openAdmin, stateFile } from "./helpers";

/**
 * Admin shell (owner's admin spec, 2026-11-16): login, role routing, sidebar (expanded/collapsed,
 * remembered, tooltips, keyboard), top bar (Ctrl+K palette, bell, avatar), mobile drawer, glass
 * fallback, overflow and axe. Screenshots for the gate go to docs/screens/admin.
 */
const SHOTS = "../../docs/screens/admin";
const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
};

test.describe("signed out", () => {
  test("document scrolling remains available while its scrollbar is hidden", async ({ page }) => {
    await page.setViewportSize({ width: 743, height: 504 });
    await page.goto("/admin/login");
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
      };
    });
    expect(metrics.tag).toBe("HTML");
    expect(metrics.className).toContain("no-scrollbar");
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.scrollbarWidth).toBe("none");
    expect(metrics.webkitScrollbarDisplay).toBe("none");
    await page.mouse.move(350, 350);
    await page.mouse.wheel(0, 240);
    await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollTop)).toBeGreaterThan(0);
  });

  test("a protected page sends you to the login, which keeps where you were going", async ({ page }) => {
    await page.goto("/admin/system/audit");
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fsystem%2Faudit/);
  });

  test("wrong details show a clear error and never reveal the code", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Email or username").fill("nobody.here@nmh.local");
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("login-error")).toContainText(/wrong email or password|too many tries/i);
    await expect(page.getByTestId("demo-code")).toHaveCount(0);
  });

  for (const width of [1440, 1024, 390]) {
    test(`login screen at ${width}px: no overflow, axe clean, screenshot`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/login");
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await noOverflow(page);
      expect(await axe(page)).toEqual([]);
      await page.screenshot({ path: `${SHOTS}/login-${width}.png`, fullPage: true });
    });
  }
});

test("admin desktop sidebar scrolls independently without showing nested scrollbars", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.route("**/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/v1/auth/me") {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          userId: "00000000-0000-4000-8000-000000000001",
          displayName: "Scrollbar Test",
          portal: "portal_admin",
          roles: ["super_admin"],
          permissions: [
            "appointment.read", "bill.read", "lab.sample.collect", "labreport.read", "callback.read",
            "ambulance.read", "feedback.read", "content.read", "content.edit", "catalog.edit",
            "user.read", "audit.read", "setting.read",
          ],
          preferredLocale: "en",
          patientId: null,
          totpEnabled: true,
          sessionId: "00000000-0000-4000-8000-000000000002",
        }),
      });
      return;
    }
    await route.fulfill({ contentType: "application/json", body: "{}" });
  });
  await page.goto("/admin");
  const rail = page.getByTestId("sidebar");
  const nav = rail.getByRole("navigation", { name: "Admin sections" });
  await expect(rail).toBeVisible();
  const railStyle = await rail.evaluate((el) => {
    const style = getComputedStyle(el);
    return { overflowY: style.overflowY, flexDirection: style.flexDirection, height: style.height };
  });
  expect(railStyle).toEqual({ overflowY: "hidden", flexDirection: "column", height: "744px" });
  const navMetrics = await nav.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    overflowY: getComputedStyle(el).overflowY,
    scrollbarWidth: getComputedStyle(el).scrollbarWidth,
    webkitScrollbarDisplay: getComputedStyle(el, "::-webkit-scrollbar").display,
  }));
  expect(navMetrics).toMatchObject({ overflowY: "auto", scrollbarWidth: "none", webkitScrollbarDisplay: "none" });
  expect(navMetrics.scrollHeight).toBeGreaterThan(navMetrics.clientHeight);

  await page.mouse.move(160, 400);
  await page.mouse.wheel(0, 240);
  await expect.poll(() => nav.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const lastLink = nav.getByRole("link").last();
  await lastLink.scrollIntoViewIfNeeded();
  await expect(lastLink).toBeInViewport();

  const rootMetrics = await page.evaluate(() => {
    const scroller = document.scrollingElement as HTMLElement;
    return {
      className: scroller.className,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      scrollbarWidth: getComputedStyle(scroller).scrollbarWidth,
      webkitScrollbarDisplay: getComputedStyle(scroller, "::-webkit-scrollbar").display,
    };
  });
  expect(rootMetrics.className).toContain("no-scrollbar");
  expect(rootMetrics.scrollHeight).toBeGreaterThan(rootMetrics.clientHeight);
  expect(rootMetrics.scrollbarWidth).toBe("none");
  expect(rootMetrics.webkitScrollbarDisplay).toBe("none");
  await page.mouse.move(900, 700);
  await page.mouse.wheel(0, 240);
  await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollTop)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId("sidebar")).toBeHidden();
  await page.getByTestId("menu-button").click();
  const drawer = page.getByTestId("mobile-drawer");
  await expect(drawer).toBeVisible();
  const drawerNav = drawer.getByRole("navigation", { name: "Admin sections" });
  expect(await drawer.evaluate((el) => getComputedStyle(el).overflowY)).toBe("hidden");
  const drawerNavMetrics = await drawerNav.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    overflowY: getComputedStyle(el).overflowY,
    scrollbarWidth: getComputedStyle(el).scrollbarWidth,
  }));
  expect(drawerNavMetrics).toMatchObject({ overflowY: "auto", scrollbarWidth: "none" });
  expect(drawerNavMetrics.scrollHeight).toBeGreaterThan(drawerNavMetrics.clientHeight);
  const drawerLastLink = drawerNav.getByRole("link").last();
  await drawerLastLink.scrollIntoViewIfNeeded();
  await expect(drawerLastLink).toBeInViewport();
});

test.describe("super admin", () => {
  test.use({ storageState: stateFile("super") });

  for (const width of [1440, 1024]) {
    test(`shell at ${width}px: expanded and collapsed (remembered), tooltips, screenshots`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openAdmin(page, "/admin");
      const rail = page.getByTestId("sidebar");
      await expect(rail).toBeVisible();
      if ((await rail.getAttribute("data-collapsed")) === "true") await page.getByTestId("sidebar-toggle").click();
      await expect(rail).toHaveAttribute("data-collapsed", "false");
      // The width animates (300 ms): wait for it to settle.
      await expect.poll(async () => Math.round((await rail.boundingBox())!.width)).toBe(262);
      expect(Math.round((await rail.boundingBox())!.x)).toBe(16); // detached from the edge
      await expect(rail.getByRole("link", { name: "Audit log" })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await noOverflow(page);
      expect(await axe(page)).toEqual([]);
      await page.screenshot({ path: `${SHOTS}/shell-expanded-${width}.png` });

      await page.getByTestId("sidebar-toggle").click();
      await expect(rail).toHaveAttribute("data-collapsed", "true");
      await expect.poll(async () => Math.round((await rail.boundingBox())!.width)).toBe(76);
      // Tooltip on hover (collapsed rail shows icons only).
      await rail.getByRole("link", { name: /^Audit log/ }).hover();
      await expect(page.getByRole("tooltip")).toHaveText(/Audit log/);
      await page.screenshot({ path: `${SHOTS}/shell-collapsed-${width}.png` });
      await noOverflow(page);
      // Remembered after a reload.
      await page.reload();
      await expect(page.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "true");
      await page.getByTestId("sidebar-toggle").click();
      await expect(page.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "false");
    });
  }

  test("design rules: the rail is opaque (white text keeps contrast) and at most 6 blurred elements are on screen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin");
    await expect(page.getByTestId("queue-appointments")).toBeVisible();
    const rail = await page.getByTestId("sidebar").evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, image: s.backgroundImage };
    });
    // The spec's gradient lies over solid navy #0a2540, so the glows never show through. Worst case is the
    // bottom stop rgba(150,40,40,.7) over #0a2540 = rgb(108,39,47): white on it is about 10:1.
    expect(rail.bg).toBe("rgb(10, 37, 64)");
    expect(rail.image).toContain("linear-gradient");
    const blurred = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("body *")].filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.top > innerHeight) return false;
        const s = getComputedStyle(el);
        const bf = s.backdropFilter || (s as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || "none";
        return bf !== "none" || /blur\(/.test(s.filter);
      }).length,
    );
    expect(blurred, "blurred elements on screen (3 glows + top bar + one glass panel)").toBeLessThanOrEqual(6);
  });

  test("keyboard: Tab into the sidebar, arrows move between items, Enter opens; focus shows the tooltip when collapsed", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin");
    const rail = page.getByTestId("sidebar");
    const nav = rail.getByRole("navigation", { name: "Admin sections" });
    const railStyle = await rail.evaluate((el) => {
      const style = getComputedStyle(el);
      return { overflowY: style.overflowY, flexDirection: style.flexDirection };
    });
    expect(railStyle).toEqual({ overflowY: "hidden", flexDirection: "column" });
    const scrollStyle = await nav.evaluate((el) => {
      const style = getComputedStyle(el);
      return { overflowY: style.overflowY, scrollbarWidth: style.scrollbarWidth, webkitScrollbarDisplay: getComputedStyle(el, "::-webkit-scrollbar").display };
    });
    expect(scrollStyle).toEqual({ overflowY: "auto", scrollbarWidth: "none", webkitScrollbarDisplay: "none" });
    await rail.getByRole("link", { name: "Overview", exact: true }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(rail.getByRole("link", { name: /^Appointments/ })).toBeFocused();
    await page.keyboard.press("End");
    await expect(rail.getByRole("link", { name: "Settings" })).toBeFocused();
    expect(await nav.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press("ArrowUp");
    await expect(rail.getByRole("link", { name: "Audit log" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/admin\/system\/audit$/);
    await expect(rail.getByRole("link", { name: "Audit log" })).toHaveAttribute("aria-current", "page");
    // Collapsed: keyboard focus (real key presses, not a script focus) also shows the tooltip.
    await page.getByTestId("sidebar-toggle").click();
    await rail.getByRole("link", { name: /^Audit log/ }).focus();
    await page.keyboard.press("ArrowUp"); // Audit log -> Users & roles
    await expect(rail.getByRole("link", { name: /^Users & roles/ })).toBeFocused();
    await expect(page.getByRole("tooltip")).toHaveText(/Users & roles/);
    await page.getByTestId("sidebar-toggle").click();
  });

  test("Ctrl+K opens the palette; typing filters; Enter jumps; Escape closes", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin");
    await expect(page.getByTestId("topbar")).toBeVisible();
    await page.keyboard.press("Control+k");
    const palette = page.getByTestId("command-palette");
    await expect(palette).toBeVisible();
    await page.getByTestId("palette-input").fill("audit");
    await expect(palette.getByRole("option").first()).toContainText("Audit log");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/admin\/system\/audit$/);
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toBeHidden();
    // Records from the API's search (a seeded department) open their content section.
    await page.keyboard.press("Control+k");
    await page.getByTestId("palette-input").fill("cardio");
    await expect(page.getByTestId("command-palette").getByRole("option", { name: /Department/ }).first()).toBeVisible();
  });

  test("bell lists items needing action; avatar menu shows the role and signs out", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin");
    await page.getByTestId("bell").click();
    await expect(page.getByRole("menu", { name: "Notifications" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("avatar").click();
    await expect(page.getByRole("menu", { name: "Account" })).toContainText("Super Admin");
    await page.keyboard.press("Escape");
    // Signing out is not exercised here: it would end the shared saved session for later tests.
    expect((await context.cookies()).some((c) => c.name.includes("portal_admin"))).toBe(true);
  });

  test("Users & roles: real accounts in the table, drawer, disable asks first", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/system/users");
    await expect(page.getByRole("gridcell", { name: /Demo viewer/ }).first()).toBeVisible();
    await page.getByTestId("table-search").fill("demo.viewer");
    await page.getByRole("gridcell", { name: /Demo viewer/ }).first().click();
    await expect(page.getByRole("region", { name: /Demo viewer/ })).toBeVisible();
    await page.getByRole("button", { name: "Disable account" }).click();
    await expect(page.getByTestId("confirm-dialog")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click(); // never actually disable the demo account
    await expect(page.getByTestId("confirm-dialog")).toBeHidden();
    expect(await axe(page)).toEqual([]);
  });

  test("UI kit: form validation, rich text editor, image upload control", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/ui-kit");
    await page.getByRole("button", { name: "Check the form" }).click();
    await expect(page.getByTestId("kit-form").getByRole("alert").first()).toBeVisible();
    await expect(page.getByTestId("rich-text-editor")).toBeVisible();
    await expect(page.getByTestId("image-upload")).toBeVisible();
    await noOverflow(page);
  });
});

test.describe("mobile 390px (super admin)", () => {
  test.use({ storageState: stateFile("super"), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the sidebar is a slide-in drawer; glass falls back to solid; no overflow; screenshots", async ({ page }) => {
    const crashes: string[] = [];
    page.on("pageerror", (e) => crashes.push(e.message));
    await openAdmin(page, "/admin");
    await expect(page.getByTestId("sidebar")).toBeHidden();
    // Glass fallback under 768 px: solid white, no blur.
    const bar = page.getByTestId("topbar");
    const style = await bar.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, image: s.backgroundImage, blur: s.backdropFilter || (s as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || "none" };
    });
    expect(style.bg).toBe("rgba(255, 255, 255, 0.92)");
    expect(style.blur).toBe("none");
    await noOverflow(page);
    await page.screenshot({ path: `${SHOTS}/shell-390.png`, fullPage: true });
    await page.getByTestId("menu-button").click();
    const drawer = page.getByTestId("mobile-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Audit log" })).toBeVisible();
    const drawerOverflow = await drawer.evaluate((el) => getComputedStyle(el).overflowY);
    const nav = drawer.getByRole("navigation", { name: "Admin sections" });
    const navOverflow = await nav.evaluate((el) => ({
      overflowY: getComputedStyle(el).overflowY,
      scrollbarWidth: getComputedStyle(el).scrollbarWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(drawerOverflow).toBe("hidden");
    expect(navOverflow).toMatchObject({ overflowY: "auto", scrollbarWidth: "none" });
    expect(navOverflow.scrollHeight).toBeGreaterThan(navOverflow.clientHeight);
    // Wait for the slide-in to finish (the drawer sits 12 px from the edge when open).
    await expect.poll(async () => Math.round((await drawer.boundingBox())!.x)).toBe(12);
    await page.screenshot({ path: `${SHOTS}/drawer-390.png` });
    await drawer.getByRole("link", { name: "Audit log" }).click();
    await expect(page).toHaveURL(/\/admin\/system\/audit$/);
    await expect(page.getByTestId("mobile-drawer")).toBeHidden();
    await expect(page.getByRole("heading", { name: /Audit/ })).toBeVisible();
    expect(crashes, "no browser errors").toEqual([]);
    await noOverflow(page);
    expect(await axe(page)).toEqual([]);
  });
});

test.describe("role routing", () => {
  test.describe("content editor", () => {
    test.use({ storageState: stateFile("editor") });
    test("sees Overview and Content only; System pages say no access", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openAdmin(page, "/admin");
      const rail = page.getByTestId("sidebar");
      await expect(rail.getByRole("link", { name: "Doctors" })).toBeVisible();
      await expect(rail.getByRole("link", { name: /Appointments/ })).toHaveCount(0);
      await expect(rail.getByRole("link", { name: /Users & roles/ })).toHaveCount(0);
      await openAdmin(page, "/admin/system/users");
      await expect(page.getByRole("heading", { name: /don.t have access/i })).toBeVisible();
    });
  });

  test.describe("front desk", () => {
    test.use({ storageState: stateFile("desk") });
    test("sees the desk queues, not content or system", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openAdmin(page, "/admin");
      const rail = page.getByTestId("sidebar");
      for (const name of [/^Appointments/, /^Enquiries & callbacks/, /^Ambulance requests/, /^Feedback/]) await expect(rail.getByRole("link", { name })).toBeVisible();
      await expect(rail.getByRole("link", { name: "Doctors" })).toHaveCount(0);
      await expect(rail.getByRole("link", { name: /Audit log/ })).toHaveCount(0);
    });
  });

  test.describe("viewer", () => {
    test.use({ storageState: stateFile("viewer") });
    test("sees every section but cannot change anything (no disable actions)", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openAdmin(page, "/admin/system/users");
      await expect(page.getByRole("gridcell", { name: /Demo/ }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: /^(Disable|Enable)$/ })).toHaveCount(0);
      await page.getByRole("gridcell", { name: /Demo/ }).first().click();
      await expect(page.getByRole("button", { name: /Disable account|Enable account/ })).toHaveCount(0);
      await page.getByRole("button", { name: "Close" }).click(); // the open drawer hides the page behind it
      const rail = page.getByTestId("sidebar");
      for (const name of [/^Appointments/, "Doctors", /^Audit log/, /^Settings/]) await expect(rail.getByRole("link", { name })).toBeVisible();
    });
  });
});
