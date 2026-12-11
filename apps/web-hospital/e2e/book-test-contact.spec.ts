import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { quietPopup, randomMobile } from "./helpers";

/**
 * Hero actions and the Book Test contact fields (2026-11-12 change request):
 *  - the hero (2026-11-14 change) shows one bar of two equal actions, Book Appointment and Book Test,
 *    side by side at every width; no Find a doctor or Emergency in it;
 *  - Book Test checkout asks Name, Mobile (OTP-verified), Email (optional) first;
 *  - no name blocks; a bad email blocks; no email passes; name + email pass and show on the confirmation.
 * Screenshots of every case go to docs/screens/book-test-contact/.
 */
const API = process.env.API_URL ?? "http://localhost:4000";
const OUT = new URL("../../../docs/screens/book-test-contact/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const shot = (page: Page, name: string, fullPage = true) => page.screenshot({ path: new URL(`${name}.png`, OUT).pathname.replace(/^\/([A-Za-z]:)/, "$1"), fullPage });

test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ context }) => quietPopup(context));

for (const width of [1440, 390]) {
  for (const locale of ["te", "en"]) {
    test(`hero: one bar of two equal actions at ${width}px (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(`/${locale}`);
      const actions = page.getByTestId("hero-actions");
      await expect(actions.locator(":scope > *")).toHaveCount(2);
      const book = page.getByTestId("hero-book");
      const testBtn = page.getByTestId("hero-book-test");
      await expect(testBtn).toHaveAttribute("href", `/${locale}/book-test`);
      // No Find a doctor or Emergency in the hero (2026-11-14).
      await expect(page.getByTestId("hero").locator(`a[href='/${locale}/doctors'], a[href='/${locale}/emergency']`)).toHaveCount(0);
      const [a, b] = [(await book.boundingBox())!, (await testBtn.boundingBox())!];
      expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(0.5); // same height
      expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(0.5); // side by side
      expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1); // same width
      await shot(page, `hero-${locale}-${width}`, false);
    });
  }
}

test("Book Test form: name required, email optional and validated, both on the confirmation", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const lt = (await (await fetch(`${API}/v1/public/lab-tests`)).json()).items[0] as { slug: string };
  const addAndCheckout = async () => {
    await page.goto(`/en/book-test/test/${lt.slug}`);
    await page.getByTestId("add-test").click();
    await expect(page.getByTestId("add-test")).toContainText("In cart");
    await page.goto("/en/book-test/checkout");
  };
  const pickSlot = async () => {
    await page.getByTestId("slot-day").nth(1).click();
    await page.locator("[data-testid=slot-time]:not([disabled])").first().click();
    await page.getByTestId("pay-counter").check();
  };

  await addAndCheckout();
  // Existing OTP flow, unchanged.
  const mobile = randomMobile();
  await page.locator("#si-mobile").fill(mobile);
  await page.getByTestId("signin-send").click();
  // DEMO build: the mock code is filled in for the user.
  await expect(page.locator("#si-code")).toHaveValue("123456");
  await page.getByTestId("signin-verify").click();
  await page.locator("#si-name").fill("Lakshmi Devi");
  await page.locator("#si-age").fill("52");
  await page.getByTestId("signin-register").click();
  await expect(page.getByTestId("checkout")).toBeVisible({ timeout: 20_000 });

  // Field order: Name, Mobile, Email, then the tests and the rest of the flow.
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  const order = [await y("contact-name"), await y("contact-mobile"), await y("contact-email"), await y("checkout-items"), await y("place-order")];
  expect([...order].sort((p, q) => p - q)).toEqual(order);
  await expect(page.getByTestId("contact-mobile")).toHaveValue(mobile);
  await expect(page.getByText("Email (optional)")).toBeVisible();

  // 1. No name: blocked, the error is next to the field.
  await page.getByTestId("contact-name").fill("");
  await pickSlot();
  await page.getByTestId("place-order").click();
  await expect(page.locator("#co-name-err")).toHaveText("Write the full name.");
  await expect(page.getByTestId("contact-name")).toBeFocused();
  await expect(page).toHaveURL(/\/en\/book-test\/checkout$/);
  await shot(page, "case1-no-name-blocked");

  // 1b. Digits in the name: blocked too.
  await page.getByTestId("contact-name").fill("Ravi 2");
  await page.getByTestId("place-order").click();
  await expect(page.locator("#co-name-err")).toHaveText("Use letters and spaces only, 2 to 60 characters.");
  await expect(page).toHaveURL(/\/en\/book-test\/checkout$/);

  // 2. Bad email: blocked.
  await page.getByTestId("contact-name").fill("Ravi Kumar");
  await page.getByTestId("contact-email").fill("ravi@");
  await page.getByTestId("place-order").click();
  await expect(page.locator("#co-email-err")).toContainText("Check the email address");
  await expect(page.locator("#co-name-err")).toHaveCount(0);
  await expect(page).toHaveURL(/\/en\/book-test\/checkout$/);
  await shot(page, "case2-bad-email-blocked");

  // 3. No email: passes; the confirmation shows the name and no email row.
  await page.getByTestId("contact-email").fill("");
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/en\/book-test\/orders\/[^/?]+\?placed=1/, { timeout: 20_000 });
  await expect(page.getByTestId("order-contact-name")).toHaveText("Ravi Kumar");
  await expect(page.getByTestId("order-contact-email")).toHaveCount(0);
  const id1 = new URL(page.url()).pathname.split("/").pop()!;
  const rec1 = await (await page.request.get(`/v1/stores/orders/${id1}`, { headers: { "x-nmh-portal": "portal_patient" } })).json();
  expect(rec1).toMatchObject({ contactName: "Ravi Kumar", contactEmail: null, contactMobile: mobile });
  await shot(page, "case3-no-email-passes");

  // 4. Name and email: passes; both on the confirmation and in the order record.
  await addAndCheckout();
  await expect(page.getByTestId("checkout")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("contact-name").fill("Ravi Kumar");
  await page.getByTestId("contact-email").fill("Ravi.Kumar@Example.com");
  await pickSlot();
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/en\/book-test\/orders\/[^/?]+\?placed=1/, { timeout: 20_000 });
  await expect(page.getByTestId("order-contact-name")).toHaveText("Ravi Kumar");
  await expect(page.getByTestId("order-contact-email")).toHaveText("ravi.kumar@example.com");
  const id2 = new URL(page.url()).pathname.split("/").pop()!;
  const rec2 = await (await page.request.get(`/v1/stores/orders/${id2}`, { headers: { "x-nmh-portal": "portal_patient" } })).json();
  expect(rec2).toMatchObject({ contactName: "Ravi Kumar", contactEmail: "ravi.kumar@example.com", contactMobile: mobile });
  await shot(page, "case4-name-and-email-pass");
});

test("Book Appointment: step 2 moves to a day with free times; the mock code is filled in; booking completes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/en/book");
  const flow = page.getByTestId("booking-flow");
  await flow.locator("#bk-name").fill("Ravi Kumar");
  await flow.locator("#bk-mobile").fill(randomMobile());
  await flow.locator("#bk-dept").selectOption({ index: 1 });
  await flow.getByRole("checkbox").first().check();
  await flow.locator("form button[type=submit]").click();
  // Step 2: free times are shown (never a dead end), pick the first.
  const time = flow.getByRole("radiogroup").getByRole("radio").first();
  await expect(time).toBeVisible({ timeout: 30_000 });
  await time.click();
  await shot(page, "booking-step2-times");
  await flow.getByRole("button", { name: /send code/i }).click();
  await expect(flow.locator("#bk-code")).toHaveValue("123456", { timeout: 20_000 });
  await shot(page, "booking-step3-mock-code");
  await page.getByTestId("booking-confirm").click();
  await expect(page.getByTestId("booking-done")).toBeVisible({ timeout: 30_000 });
  await shot(page, "booking-done");
});
