import { expect, test } from "@playwright/test";
import { quietPopup, randomMobile } from "./helpers";

/** "Request a call back" card on the home page (2026-11-14). Screenshots: docs/screens/callback/. */
const SHOTS = "../../docs/screens/callback";
test.beforeEach(async ({ context }) => quietPopup(context));

for (const [w, locale] of [[1440, "en"], [390, "te"]] as const) {
  test(`call back card at ${w}px (${locale}): checks the fields, then sends and shows the reference`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`/${locale}`);
    const card = page.getByTestId("callback-card");
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await card.screenshot({ path: `${SHOTS}/callback-${locale}-${w}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    // Nothing filled: three errors, nothing sent.
    await card.getByTestId("callback-submit").click();
    await expect(card.getByRole("alert")).toHaveCount(3);
    await card.screenshot({ path: `${SHOTS}/callback-errors-${locale}-${w}.png` });

    // Fill it in, pick a time and topic, send.
    await card.locator("#cbc-name").fill("Ravi Kumar");
    await card.locator("#cbc-mobile").fill(randomMobile());
    await card.locator("[data-time=evening]").click();
    await expect(card.locator("[data-time=evening]")).toHaveAttribute("aria-pressed", "true");
    await card.locator("[data-topic=insurance]").click();
    await card.getByTestId("consent-tick").check();
    const sent = page.waitForResponse((r) => r.url().includes("/v1/public/callbacks") && r.request().method() === "POST");
    await card.getByTestId("callback-submit").click();
    const res = await sent;
    expect(res.status()).toBe(201);
    expect(res.request().postDataJSON()).toMatchObject({ kind: "contact", name: "Ravi Kumar", message: "Request a call back. Topic: Insurance or scheme. Preferred time: evening." });
    const done = card.getByTestId("callback-sent");
    await expect(done).toBeVisible();
    await expect(done).toContainText(/CB[A-Z0-9]+|[A-Z0-9]{6,}/);
    await card.screenshot({ path: `${SHOTS}/callback-sent-${locale}-${w}.png` });
  });
}
