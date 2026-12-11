import { expect, request as pwRequest, test, type APIRequestContext, type Page } from "@playwright/test";
import { otpFor, quietPopup, randomMobile } from "./helpers";

/**
 * Milestone 6 store flows against the production build and the real API (Mock payment provider):
 *  - Book Test with online payment, and with pay-at-counter; tracking moves when the lab marks progress;
 *  - the cart survives a reload and the sign-in (anonymous cart merges into the account);
 *  - checkout errors are shown in Telugu next to the field;
 *  - Pharmacy with a prescription upload, with ENABLE_ONLINE_PHARMACY off (reserve for pick-up) and on;
 *  - the privacy data-request form reaches the API.
 */
const API = process.env.API_URL ?? "http://localhost:4000";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Demo-Narayana-2026";
const FLAG = "ENABLE_ONLINE_PHARMACY";
// 1x1 PNG (the API sniffs the magic bytes of every upload).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ context }) => quietPopup(context));

async function staff(user: string, portal: string): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: API, extraHTTPHeaders: { "x-nmh-portal": portal } });
  const r = await ctx.post("/v1/auth/login", { data: { identifier: user, password: DEMO_PASSWORD, portal } });
  expect(r.status(), await r.text()).toBe(200);
  return ctx;
}

async function setFlag(on: boolean) {
  const admin = await staff("demo.admin", "portal_admin");
  expect((await admin.put(`/v1/admin/flags/${FLAG}`, { data: { enabled: on } })).status()).toBe(200);
  await admin.dispose();
}

async function first<T>(path: string): Promise<T> {
  const r = await (await fetch(`${API}${path}`)).json();
  return r.items[0] as T;
}

/** Signs in on the checkout with a new mobile and registers the patient once. */
async function signInAndRegister(page: Page, name = "E2E Store Patient") {
  const mobile = randomMobile();
  await page.locator("#si-mobile").fill(mobile);
  await page.getByTestId("signin-send").click();
  await page.locator("#si-code").fill(await otpFor(mobile));
  await page.getByTestId("signin-verify").click();
  await page.locator("#si-name").fill(name);
  await page.locator("#si-age").fill("47");
  await page.getByTestId("signin-register").click();
  await expect(page.getByTestId("checkout")).toBeVisible({ timeout: 20_000 });
  return mobile;
}

async function pickLabSlot(page: Page) {
  // Tomorrow, so a slot is always in the future whatever the time of the run.
  await page.getByTestId("slot-day").nth(1).click();
  // Times and places left come from the API; a full time is disabled.
  await page.locator("[data-testid=slot-time]:not([disabled])").first().click();
}

const stepDone = (page: Page, key: string) => page.locator(`[data-testid=order-steps] [data-step=${key}]`);

test("Book Test: online payment (mock), cart kept across reload and sign-in, Telugu errors", async ({ page }) => {
  test.setTimeout(150_000);
  const t = await first<{ slug: string; nameTe: string }>("/v1/public/lab-tests");
  await page.goto(`/te/book-test/test/${t.slug}`);
  await page.getByTestId("add-test").click();
  await expect(page.getByTestId("add-test")).toContainText("కార్ట్‌లో ఉంది");
  // Reload: the cart lives on the server (httpOnly cookie before sign-in).
  await page.reload();
  await expect(page.getByTestId("cart-badge")).toContainText("1");
  await page.goto("/te/book-test/cart");
  await expect(page.getByTestId("cart-row")).toHaveCount(1);
  const total = (await page.getByTestId("cart-total").textContent())!.trim();
  await page.getByTestId("go-checkout").click();
  await signInAndRegister(page);
  // After sign-in the anonymous cart was merged into the account: same items, same total.
  await expect(page.getByTestId("checkout")).toContainText(total);
  await page.goto("/te/book-test/cart");
  await expect(page.getByTestId("cart-row")).toHaveCount(1);
  await page.getByTestId("go-checkout").click();
  // Telugu validation: no lab time picked yet.
  await page.getByTestId("place-order").click();
  await expect(page.getByText("ల్యాబ్ కోసం రోజు, సమయం ఎంచుకోండి.")).toBeVisible();
  await pickLabSlot(page);
  // Name is required on the Book Test contact fields (2026-11-12 change).
  await page.getByTestId("contact-name").fill("Lakshmi Devi");
  await page.getByTestId("pay-online").check();
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/te\/book-test\/orders\/[^/?]+\?placed=1/, { timeout: 20_000 });
  await expect(page.getByTestId("order-track")).toBeVisible();
  await expect(stepDone(page, "paid")).toHaveAttribute("data-done", "false");
  await page.getByTestId("order-pay").click();
  await page.getByTestId("mock-pay-upi").click();
  await expect(stepDone(page, "paid")).toHaveAttribute("data-done", "true", { timeout: 30_000 });
  // The cart is empty after checkout.
  await page.goto("/te/book-test/cart");
  await expect(page.getByTestId("cart-empty")).toBeVisible();
});

test("Book Test: pay at the counter; tracking updates when the lab marks progress", async ({ page }) => {
  test.setTimeout(150_000);
  const pkg = await first<{ slug: string }>("/v1/public/packages");
  await page.goto(`/en/book-test/package/${pkg.slug}`);
  await page.getByTestId("add-package").click();
  await expect(page.getByTestId("add-package")).toContainText("In cart");
  await page.goto("/en/book-test/checkout");
  await signInAndRegister(page);
  await pickLabSlot(page);
  // The optional doctor's test slip (BUILD_PROMPT 5, item 8).
  await page.getByTestId("rx-input").setInputFiles({ name: "test-slip.png", mimeType: "image/png", buffer: PNG });
  await page.getByTestId("contact-name").fill("Lakshmi Devi");
  await page.getByTestId("pay-counter").check();
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/en\/book-test\/orders\/[^/?]+/, { timeout: 20_000 });
  const orderId = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByTestId("order-status")).toHaveText("Booked");
  await expect(stepDone(page, "sample")).toHaveAttribute("data-done", "false");
  // The lab collects the sample (real API, lab login): the open page shows it within one poll.
  const lab = await staff("demo.lab", "portal_lab");
  const so = await (await lab.get(`/v1/stores/orders/${orderId}`)).json();
  // The lab sees the uploaded test slip on the order.
  const lo = await (await lab.get(`/v1/lab/orders/${so.labOrders[0].id}`)).json();
  expect(lo.rxFileId).toBeTruthy();
  const r = await lab.post(`/v1/lab/orders/${so.labOrders[0].id}/samples`, { data: { sampleType: "Blood" } });
  expect(r.status(), await r.text()).toBeLessThan(300);
  await lab.dispose();
  await expect(stepDone(page, "sample")).toHaveAttribute("data-done", "true", { timeout: 25_000 });
  await expect(page.getByTestId("order-status")).toHaveText("Sample taken");
  // My orders lists it and links back to the tracking page.
  await page.goto("/en/book-test/orders");
  await expect(page.locator(`a[href="/en/book-test/orders/${orderId}"]`)).toBeVisible();
});

async function pharmacyOrder(page: Page, online: boolean) {
  const meds = (await (await fetch(`${API}/v1/public/medicines?rx=yes&limit=60`)).json()).items as { slug: string; inStock: boolean }[];
  const med = meds.find((m) => m.inStock)!;
  await page.goto(`/te/pharmacy/medicine/${med.slug}`);
  await page.getByTestId("add-medicine").click();
  await expect(page.getByTestId("add-medicine")).toContainText("కార్ట్‌లో ఉంది");
  await page.goto("/te/pharmacy/checkout");
  await signInAndRegister(page);
  if (online) await expect(page.getByTestId("pay-online")).toBeVisible();
  else {
    await expect(page.getByTestId("pay-online")).toHaveCount(0);
    await expect(page.getByTestId("place-order")).toHaveText("తీసుకెళ్లడానికి రిజర్వ్ చేయండి");
  }
  // Telugu error: the prescription is required for this medicine.
  await page.getByTestId("place-order").click();
  await expect(page.getByText("ప్రిస్క్రిప్షన్ అప్‌లోడ్ చేయండి (ఫోటో లేదా PDF, 5 MB వరకు).")).toBeVisible();
  await page.getByTestId("rx-input").setInputFiles({ name: "prescription.png", mimeType: "image/png", buffer: PNG });
  if (online) await page.getByTestId("pay-online").check();
  await page.getByTestId("place-order").click();
  await expect(page).toHaveURL(/\/te\/pharmacy\/orders\/[^/?]+/, { timeout: 30_000 });
  // The pharmacist checks the prescription first (payment, if online, comes after).
  await expect(page.getByTestId("order-status")).toHaveText("ప్రిస్క్రిప్షన్ తనిఖీలో ఉంది");
  await expect(page.getByTestId("order-pay")).toHaveCount(0);
  return new URL(page.url()).pathname.split("/").pop()!;
}

test.describe("Pharmacy with a prescription upload", () => {
  let before: boolean | null = null;
  test.beforeAll(async () => {
    before = (await (await fetch(`${API}/v1/public/features`)).json()).onlinePharmacy;
  });
  test.afterAll(async () => {
    if (before !== null) await setFlag(before);
  });

  test("flag off: reserve for pick-up, counter payment only", async ({ page }) => {
    test.setTimeout(150_000);
    await setFlag(false);
    await page.goto("/te/pharmacy");
    await expect(page.getByTestId("reserve-mode")).toBeVisible();
    const id = await pharmacyOrder(page, false);
    // The pharmacist verifies the prescription: the order page moves on by itself.
    const ph = await staff("demo.pharmacist", "portal_pharmacy");
    const so = await (await ph.get(`/v1/stores/orders/${id}`)).json();
    expect((await ph.post(`/v1/pharmacy/orders/${so.pharmacyOrders[0].id}/verify-rx`, { data: { approve: true } })).status()).toBeLessThan(300);
    await ph.dispose();
    await expect(page.getByTestId("order-status")).toHaveText("ప్రిస్క్రిప్షన్ తనిఖీ అయింది", { timeout: 25_000 });
  });

  test("flag on: online payment offered; it opens after the prescription is verified", async ({ page }) => {
    test.setTimeout(150_000);
    await setFlag(true);
    await page.goto("/te/pharmacy");
    await expect(page.getByTestId("reserve-mode")).toHaveCount(0);
    const id = await pharmacyOrder(page, true);
    const ph = await staff("demo.pharmacist", "portal_pharmacy");
    const so = await (await ph.get(`/v1/stores/orders/${id}`)).json();
    expect((await ph.post(`/v1/pharmacy/orders/${so.pharmacyOrders[0].id}/verify-rx`, { data: { approve: true } })).status()).toBeLessThan(300);
    await ph.dispose();
    await expect(page.getByTestId("order-pay")).toBeVisible({ timeout: 25_000 });
    await page.getByTestId("order-pay").click();
    await page.getByTestId("mock-pay-upi").click();
    await expect(stepDone(page, "paid")).toHaveAttribute("data-done", "true", { timeout: 30_000 });
  });
});

test("privacy: the data-request form reaches the API; legal pages and the consent notice exist", async ({ page }) => {
  test.setTimeout(120_000);
  for (const p of ["privacy", "terms", "disclaimer", "consent-notice", "accessibility"]) {
    const r = await page.goto(`/en/${p}`);
    expect(r?.status(), p).toBe(200);
  }
  await page.goto("/en/consent-notice");
  await expect(page.getByTestId("consent-texts").locator("li").first()).toBeVisible();
  await page.goto("/en/data-request");
  const mobile = randomMobile();
  await page.locator("#si-mobile").fill(mobile);
  await page.getByTestId("signin-send").click();
  await page.locator("#si-code").fill(await otpFor(mobile));
  await page.getByTestId("signin-verify").click();
  await page.locator("#si-name").fill("E2E Privacy Patient");
  await page.locator("#si-age").fill("33");
  await page.getByTestId("signin-register").click();
  await page.getByTestId("datarequest-submit").click();
  const done = page.getByTestId("datarequest-done");
  await expect(done).toBeVisible({ timeout: 20_000 });
  const ref = /DR[A-Z0-9]{7}/.exec((await done.textContent()) ?? "")?.[0];
  expect(ref).toBeTruthy();
  // The same account sees it through the API.
  const mine = await page.evaluate(async () => (await fetch("/v1/my/data-requests", { headers: { "x-nmh-portal": "portal_patient" } })).json());
  expect(mine.items.map((i: { refCode: string }) => i.refCode)).toContain(ref);
});

test("first visit: '/' opens the language chooser once; the choice is remembered", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page).toHaveURL(/\/te\/language$/);
  await page.getByTestId("language-chooser").locator('a[hreflang="en"]').click();
  await expect(page).toHaveURL(/\/en$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await ctx.close();
});
