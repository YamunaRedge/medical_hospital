import { expect, test } from "@playwright/test";
import { completeBooking, POPUP_FLAG } from "./helpers";

/** BUILD_PROMPT 5: the booking dialog auto-opens ONCE, 15 s after the first visit, never again after close or submit. */
test.describe("booking popup", () => {
  test("opens by itself once after 15 s, and never again after it is closed", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/te");
    await page.waitForTimeout(13_500);
    await expect(page.getByTestId("booking-dialog")).toHaveCount(0); // not before 15 s
    await expect(page.getByTestId("booking-dialog")).toBeVisible({ timeout: 4_000 });
    await expect(page.getByTestId("booking-dialog")).toHaveAttribute("data-auto", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("booking-dialog")).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), POPUP_FLAG)).toBe("closed");

    await page.reload();
    await page.goto("/en/doctors"); // another page, same visitor
    await page.waitForTimeout(17_000);
    await expect(page.getByTestId("booking-dialog")).toHaveCount(0);
    // A Book button still opens it on demand.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("nmh:book", { detail: {} }))); // the header Book button was removed (2026-11-14)
    await expect(page.getByTestId("booking-dialog")).toBeVisible();
  });

  test("never opens by itself over an urgent task: emergency, ambulance, booking and queue pages", async ({ page }) => {
    test.setTimeout(120_000);
    for (const p of ["/te/emergency", "/en/ambulance", "/te/book", "/en/queue"]) {
      await page.goto(p);
      await page.waitForTimeout(16_500);
      await expect(page.getByTestId("booking-dialog"), p).toHaveCount(0);
    }
    expect(await page.evaluate((k) => localStorage.getItem(k), POPUP_FLAG)).toBeNull(); // still "first visit" elsewhere
  });

  test("a booking made on the Book page also stops the popup for good", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/en/book");
    await completeBooking(page);
    expect(await page.evaluate((k) => localStorage.getItem(k), POPUP_FLAG)).toBe("submitted");
    await page.goto("/en");
    await page.waitForTimeout(16_500);
    await expect(page.getByTestId("booking-dialog")).toHaveCount(0);
  });

  test("never auto-opens again after a booking is submitted from it", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/en");
    const dialog = page.getByTestId("booking-dialog");
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await completeBooking(page, dialog.getByTestId("booking-flow"));
    await expect(dialog.getByTestId("booking-done")).toContainText(/Reference number [A-Z0-9]{6,}/);
    expect(await page.evaluate((k) => localStorage.getItem(k), POPUP_FLAG)).toBe("submitted");
    await page.keyboard.press("Escape");
    expect(await page.evaluate((k) => localStorage.getItem(k), POPUP_FLAG)).toBe("submitted");
    await page.reload();
    await page.waitForTimeout(17_000);
    await expect(page.getByTestId("booking-dialog")).toHaveCount(0);
  });
});
