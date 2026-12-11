import type { BrowserContext, Page } from "@playwright/test";

export const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
export const POPUP_FLAG = "nmh_booking_popup_v1";

/** Every page type in this milestone (one representative URL each; slugs come from the MOCK seed). */
export const PAGES = {
  home: "",
  doctors: "/doctors",
  doctor: "/doctors/dr-s-venkata-rao",
  departments: "/departments",
  department: "/departments/cardiology",
  services: "/services",
  service: "/services/angiography",
  packages: "/packages",
  package: "/packages/health-checkup",
  book: "/book",
  opd: "/opd-today",
  queue: "/queue",
  emergency: "/emergency",
  ambulance: "/ambulance",
} as const;

export const API = process.env.API_URL ?? "http://localhost:4000";
export const api = async <T>(p: string): Promise<T> => {
  const r = await fetch(`${API}${p}`, { headers: { "x-nmh-portal": "web_hospital" } });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return (await r.json()) as T;
};
const firstSlug = async (p: string) => (await api<{ items: { slug: string }[] }>(p)).items[0]!.slug;

/**
 * Every M6 page type (one representative URL each). Slugs that change with each seed (camps,
 * medicines) are looked up from the API when the test runs.
 */
export const M6_PAGES: Record<string, string | (() => Promise<string>)> = {
  insurance: "/insurance",
  arogyaSri: "/arogya-sri",
  eligibility: "/arogya-sri/eligibility",
  schemes: "/schemes",
  scheme: "/schemes/ayushman-bharat-pmjay",
  costEstimates: "/cost-estimates",
  firstVisit: "/first-visit",
  admission: "/admission-discharge",
  visitors: "/visitors",
  outstation: "/outstation",
  bloodBank: "/blood-bank",
  camps: "/camps",
  camp: async () => `/camps/${await firstSlug("/v1/public/camps")}`,
  patientRights: "/patient-rights",
  feedback: "/feedback",
  faqs: "/faqs",
  about: "/about",
  leadership: "/leadership",
  visionMission: "/vision-mission",
  accreditations: "/accreditations",
  infrastructure: "/infrastructure",
  gallery: "/gallery",
  patientStories: "/patient-stories",
  contact: "/contact",
  referringDoctors: "/referring-doctors",
  privacy: "/privacy",
  terms: "/terms",
  disclaimer: "/disclaimer",
  consentNotice: "/consent-notice",
  dataRequest: "/data-request",
  accessibility: "/accessibility",
  search: "/search?q=heart",
  offline: "/offline",
  maintenance: "/maintenance",
  language: "/language",
  labReports: "/lab-reports",
  payBill: "/pay-bill",
  trackBooking: "/track-booking",
  bookTest: "/book-test",
  labCategory: "/book-test/category/blood",
  labTest: "/book-test/test/2d-echo",
  labPackage: "/book-test/package/health-checkup",
  testCart: "/book-test/cart",
  testCheckout: "/book-test/checkout",
  testOrders: "/book-test/orders",
  testOrder: "/book-test/orders/no-such-order",
  pharmacy: "/pharmacy",
  pharmacyForm: "/pharmacy/category/tablet",
  medicine: async () => `/pharmacy/medicine/${await firstSlug("/v1/public/medicines?limit=1")}`,
  pharmacyCart: "/pharmacy/cart",
  pharmacyCheckout: "/pharmacy/checkout",
  pharmacyOrders: "/pharmacy/orders",
  pharmacyOrder: "/pharmacy/orders/no-such-order",
};

export const pagePath = async (p: string | (() => Promise<string>)) => (typeof p === "string" ? p : p());

/** The popup and the analytics question have already been answered: they never cover what a test measures. */
export async function quietPopup(ctx: BrowserContext) {
  await ctx.addInitScript((k) => localStorage.setItem(k, "closed"), POPUP_FLAG);
  await ctx.addCookies([{ name: "nmh_consent", value: "essential", domain: "localhost", path: "/", sameSite: "Lax" }]);
}

export const randomMobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

/** Reads the newest sign-in code sent to this mobile (dev inbox: Mailpit, <number>@sms.mock). */
export async function otpFor(mobile: string, timeoutMs = 20_000): Promise<string> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${mobile}@sms.mock"`)}&limit=5`);
    if (r.ok) {
      const list = (await r.json()) as { messages: { ID: string }[] };
      for (const m of list.messages ?? []) {
        const full = (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string };
        const code = /\b(\d{6})\b/.exec(full.Text)?.[1];
        if (code) return code;
      }
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error(`no sign-in code for ${mobile}`);
}

/** Fills the booking flow (inside the dialog or the page) and books the first free slot this week. */
export async function completeBooking(page: Page, scope = page.locator("[data-testid=booking-flow]")) {
  const mobile = randomMobile();
  await scope.getByLabel(/Patient name|రోగి పేరు/).fill("E2E Test Patient");
  await scope.getByLabel(/Mobile number|మొబైల్ నంబర్/).fill(mobile);
  // A department with doctors in OPD this week (General Medicine has the most).
  const dept = scope.locator("#bk-dept");
  await dept.selectOption({ label: (await dept.locator("option").filter({ hasText: /General Medicine|జనరల్ మెడిసిన్/ }).first().textContent())!.trim() });
  await scope.locator("#bk-consent").click();
  await scope.getByRole("button", { name: /Time|సమయం/ }).click();
  const days = scope.locator("button[aria-pressed]");
  for (let i = 0; i < (await days.count()); i++) {
    await days.nth(i).click();
    // Wait until this day's slots have loaded: either a free time or the "no free time" message.
    const slot = scope.getByRole("radio").first();
    const none = scope.getByText(/No free time on this day|ఈ రోజు ఖాళీ సమయం లేదు/);
    await slot.or(none).first().waitFor({ timeout: 15_000 });
    if (await slot.isVisible()) {
      await slot.click();
      break;
    }
  }
  await scope.getByRole("button", { name: /Send code|కోడ్ పంపండి/ }).click();
  await scope.locator("#bk-code").fill(await otpFor(mobile));
  await scope.getByTestId("booking-confirm").click();
  await page.getByTestId("booking-done").waitFor({ timeout: 20_000 });
  return mobile;
}
