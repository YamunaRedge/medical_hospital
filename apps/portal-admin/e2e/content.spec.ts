import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { noOverflow, openAdmin, stateFile } from "./helpers";

/**
 * Content screens: Doctors and Departments. Real API end to end: a draft stays off the website,
 * publishing shows it on the public API at once, restoring an earlier version takes it back; the
 * doctor's timetable and leave are live rows; roles without edit rights see a read-only form.
 */
const SHOTS = "../../docs/screens/admin";
const API = process.env.E2E_API_URL ?? "http://localhost:4000";

const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
};

const publicAbout = async (request: APIRequestContext, slug: string) => {
  const r = await request.get(`${API}/v1/public/doctors/${slug}`, { headers: { "x-nmh-portal": "web_hospital" } });
  expect(r.ok(), await r.text()).toBe(true);
  return String(((await r.json()) as { aboutEn?: string | null }).aboutEn ?? "");
};

/** Opens the first doctor in the list and returns its admin id. */
async function openFirstDoctor(page: Page): Promise<string> {
  await openAdmin(page, "/admin/content/doctors");
  // A doctor that is on the website (drafts left by the create test are skipped).
  const link = page.getByRole("row").filter({ hasText: "On the website" }).filter({ hasNotText: "E2E" }).first().getByRole("link");
  await expect(link).toBeVisible();
  await link.click();
  await page.waitForURL(/\/admin\/content\/doctors\/[^/]+$/);
  await expect(page.getByLabel("Web address")).not.toHaveValue("");
  return page.url().split("/").pop()!;
}

test.describe("content editor", () => {
  test.use({ storageState: stateFile("editor") });
  test.describe.configure({ mode: "serial" });

  test("doctor: draft stays off the website, publish shows it, restore takes it back", async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFirstDoctor(page);
    const slug = await page.getByLabel("Web address").inputValue();
    const about = page.getByLabel("About (English)");
    const before = await about.inputValue();
    const marker = `E2E check ${Date.now()}`;
    await about.fill(`${before} ${marker}`.trim());
    await expect(page.getByTestId("publish-state")).toContainText("unsaved edits");

    await page.getByTestId("save-draft").click();
    await expect(page.getByText("Unpublished changes").first()).toBeVisible();
    await expect(page.getByTestId("pending-changes")).toContainText("About");
    expect(await publicAbout(request, slug)).not.toContain(marker); // a draft is never public

    await page.getByTestId("publish").click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText(/Published\. The website shows it now/)).toBeVisible();
    await expect.poll(() => publicAbout(request, slug), { timeout: 5_000 }).toContain(marker);

    // Restore the version that was live before (the first "Restore" is the newest earlier version).
    await page.getByTestId("versions").getByRole("button", { name: "Restore" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText(/is live again/)).toBeVisible();
    await expect.poll(() => publicAbout(request, slug), { timeout: 5_000 }).not.toContain(marker);
    await expect(about).not.toHaveValue(new RegExp(marker));
  });

  test("doctor: add and remove an OPD session and a leave (live, no draft)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFirstDoctor(page);
    await page.getByTestId("add-session").click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Day").selectOption({ label: "Sunday" });
    await d.getByLabel("Starts").fill("22:00");
    await d.getByLabel("Ends").fill("23:00");
    await d.getByLabel("Room").fill("E2E-1");
    await d.getByLabel("Floor (Telugu)").fill("పరీక్ష అంతస్తు");
    await d.getByLabel("Floor (English)").fill("Test floor");
    await d.getByTestId("save-session").click();
    const row = page.getByTestId("sessions").getByRole("listitem").filter({ hasText: "Room E2E-1" });
    await expect(row).toContainText("Sunday");
    await expect(row).toContainText("22:00–23:00");
    await row.getByRole("button", { name: /Delete Sunday 22:00 session/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("sessions").getByText("Room E2E-1")).toHaveCount(0);

    await page.getByTestId("add-leave").click();
    await page.getByRole("dialog").getByLabel("From (hospital time)").fill("2030-01-01T09:00");
    await page.getByRole("dialog").getByLabel("Until (hospital time)").fill("2030-01-01T13:00");
    await page.getByRole("dialog").getByLabel("Reason (English)").fill("E2E leave");
    await page.getByTestId("save-leave").click();
    // A reason in one language only is refused (the contract wants both or neither).
    await expect(page.getByRole("dialog").getByText(/must both be filled/)).toBeVisible();
    await page.getByRole("dialog").getByLabel("Reason (Telugu)").fill("పరీక్ష సెలవు");
    await page.getByTestId("save-leave").click();
    const leave = page.getByTestId("leaves").getByRole("listitem").filter({ hasText: "E2E leave" });
    await expect(leave).toContainText("1 Jan 2030");
    // Edit it: the form opens with its hospital times and reasons.
    await leave.getByRole("button", { name: /Edit leave/ }).click();
    await expect(page.getByRole("dialog").getByLabel("From (hospital time)")).toHaveValue("2030-01-01T09:00");
    await page.getByRole("dialog").getByLabel("Reason (English)").fill("E2E leave edited");
    await page.getByTestId("save-leave").click();
    const edited = page.getByTestId("leaves").getByRole("listitem").filter({ hasText: "E2E leave edited" });
    await expect(edited).toBeVisible();
    await edited.getByRole("button", { name: /Delete leave/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("E2E leave")).toHaveCount(0);
  });

  test("department: a new one cannot be saved until the required fields are filled", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/departments/new");
    await page.getByTestId("save-draft").click();
    await expect(page.getByText(/fields? needs? attention/).first()).toBeVisible();
    await expect(page.getByLabel("Name (English)")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Name (Telugu)")).toBeFocused(); // the first field that needs attention
    await page.getByLabel("Name (English)").fill("Example Department");
    await expect(page.getByRole("button", { name: /Use “example-department”/ })).toBeVisible();
    // Price-free type, editor role: no price lock; nothing was created.
    await expect(page).toHaveURL(/\/departments\/new$/);
  });

  test("department: hide takes it off the website, show again puts it back", async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/departments");
    await page.getByRole("grid").getByRole("link").last().click();
    const slug = await page.getByLabel("Web address").inputValue();
    expect(slug).not.toBe("");
    const pub = () => request.get(`${API}/v1/public/departments/${slug}`, { headers: { "x-nmh-portal": "web_hospital" } }).then((r) => r.status());
    // An interrupted earlier run may have left it hidden: put it back first.
    if (await page.getByRole("button", { name: "Show on website again" }).isVisible()) {
      await page.getByRole("button", { name: "Show on website again" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Show again" }).click();
      await expect(page.getByTestId("archive")).toBeVisible();
    }
    expect(await pub()).toBe(200);
    await page.getByTestId("archive").click();
    await page.getByRole("dialog").getByRole("button", { name: "Hide" }).click();
    await expect(page.getByTestId("publish-state")).toContainText("Hidden from the website.");
    await expect.poll(pub, { timeout: 5_000 }).toBe(404);
    await page.getByRole("button", { name: "Show on website again" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Show again" }).click();
    await expect(page.getByTestId("archive")).toBeVisible();
    await expect.poll(pub, { timeout: 5_000 }).toBe(200);
  });

  test("doctor: an editor without price permission sees the fee locked", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFirstDoctor(page);
    await expect(page.getByLabel("Consultation fee")).toHaveAttribute("readonly", "");
    await expect(page.getByText("Only staff with price permission can change this.")).toBeVisible();
  });

  test("doctor: an editor creates one with a photo; it cannot be published without a fee", async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/doctors/new");
    const t = Date.now();
    await page.getByLabel("Name (Telugu)").fill("డాక్టర్ పరీక్ష");
    await page.getByLabel("Name (English)").fill(`Dr E2E Test ${t}`);
    await page.getByRole("button", { name: /^Use “dr-e2e-test-/ }).click();
    await page.getByLabel("Qualifications (Telugu)").fill("ఎంబీబీఎస్");
    await page.getByLabel("Qualifications (English)").fill("MBBS");
    const firstDept = page.locator('[data-key="departmentIds"] label').first();
    await firstDept.click();
    const deptName = (await firstDept.textContent())!.trim();
    await page.getByLabel("Main department").selectOption({ label: deptName });

    // Photo: real presigned upload, crop, Telugu + English description.
    await page.locator('input[type="file"]').first().setInputFiles("../../assets/photos/patient-1.jpg");
    await page.getByTestId("crop-done").click();
    await page.getByLabel("What the photo shows (Telugu)").fill("పరీక్ష ఫోటో");
    await page.getByLabel("What the photo shows (English)").fill("Test photo");
    await page.getByTestId("upload-photo").click();
    await expect(page.getByTestId("current-photo")).toBeVisible();
    await expect.poll(() => page.getByTestId("current-photo").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 15_000 }).toBe(true);

    await page.getByTestId("save-draft").click();
    await expect(page.getByText(/Saved as a draft/)).toBeVisible();
    await page.waitForURL(/\/admin\/content\/doctors\/(?!new)[^/]+$/);

    await page.getByTestId("publish").click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText(/Set the consultation fee before publishing/)).toBeVisible();
    await expect(page.getByTestId("publish-state")).toContainText("Not on the website yet");
  });

  test("lists and editors pass axe; screenshots", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/doctors");
    await expect(page.getByRole("grid").getByRole("link").first()).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/content-doctors-list.png` });
    await openFirstDoctor(page);
    await expect(page.getByTestId("sessions").or(page.getByText(/No OPD sessions yet/))).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/content-doctor-editor.png`, fullPage: true });
    await openAdmin(page, "/admin/content/departments");
    await page.getByRole("grid").getByRole("link").first().click();
    await expect(page.getByLabel("Web address")).not.toHaveValue("");
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/content-department-editor.png`, fullPage: true });
  });

  test("editor fits a 390 px phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFirstDoctor(page);
    await expect(page.getByLabel("About (Telugu)")).toBeVisible();
    await noOverflow(page);
    await openAdmin(page, "/admin/content/doctors");
    await expect(page.getByRole("grid").getByRole("link").first()).toBeVisible();
    await noOverflow(page);
    await openAdmin(page, "/admin/content/departments");
    await page.getByRole("grid").getByRole("link").first().click();
    await expect(page.getByLabel("Web address")).not.toHaveValue("");
    await noOverflow(page);
  });
});

test.describe("viewer", () => {
  test.use({ storageState: stateFile("viewer") });
  test("sees doctors read-only: no add, save, publish or timetable changes", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/doctors");
    await expect(page.getByTestId("content-new")).toHaveCount(0);
    await openFirstDoctor(page);
    await expect(page.getByText(/your role cannot change it/)).toBeVisible();
    await expect(page.getByTestId("save-draft")).toHaveCount(0);
    await expect(page.getByTestId("publish")).toHaveCount(0);
    await expect(page.getByTestId("add-session")).toHaveCount(0);
    await expect(page.getByLabel("Name (English)")).toHaveAttribute("readonly", "");
  });
});

test.describe("front desk", () => {
  test.use({ storageState: stateFile("desk") });
  test("cannot open a doctor's editor", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/doctors/any-id");
    await expect(page.getByRole("heading", { name: /don.t have access to Doctors/i })).toBeVisible();
  });
});
