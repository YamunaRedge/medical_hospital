import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { noOverflow, openAdmin, stateFile } from "./helpers";

/**
 * Content screens 2: Health packages, FAQs, pop-up posters, Insurance & schemes. Real API end to end
 * (the editor is the shared one, tested in depth in content.spec.ts): each list and editor loads real
 * rows, a FAQ edit goes live and is restored, prices stay locked for a Content Editor, a seeded
 * poster's button reads back as the website action it is, and both insurance lists are on one page.
 */
const SHOTS = "../../docs/screens/admin";
const API = process.env.E2E_API_URL ?? "http://localhost:4000";

const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
};

/** Opens the first published item of a list (by its grid row) and waits for the form. */
async function openFirst(page: Page, path: string, table?: string) {
  await openAdmin(page, path);
  const scope = table ? page.getByRole("region", { name: table }).or(page.locator("section", { has: page.getByRole("heading", { name: table }) })) : page;
  const link = scope.getByRole("row").filter({ hasText: "On the website" }).filter({ hasNotText: "E2E" }).first().getByRole("link");
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByTestId("publish-state")).toContainText("On the website since");
}

test.describe("content editor", () => {
  test.use({ storageState: stateFile("editor") });
  test.describe.configure({ mode: "serial" });

  test("FAQ: an edited answer goes live on publish and comes back on restore", async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFirst(page, "/admin/content/faqs");
    const id = page.url().split("/").pop()!;
    const answer = page.getByLabel("Answer (English)");
    const before = await answer.inputValue();
    const marker = `E2E ${Date.now()}`;
    await answer.fill(`${before} ${marker}`);
    const publicAnswer = async () => {
      const r = await request.get(`${API}/v1/public/faqs`, { headers: { "x-nmh-portal": "web_hospital" } });
      return String(((await r.json()) as { items: { id: string; answerEn: string }[] }).items.find((f) => f.id === id)?.answerEn ?? "");
    };
    await page.getByTestId("publish").click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
    await expect.poll(publicAnswer, { timeout: 5_000 }).toContain(marker);
    await page.getByTestId("versions").getByRole("button", { name: "Restore" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
    await expect.poll(publicAnswer, { timeout: 5_000 }).not.toContain(marker);
  });

  test("package: tests listed, prices locked for an editor without price permission", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFirst(page, "/admin/content/packages");
    await expect(page.getByLabel("Test 1: group (English)")).not.toHaveValue("");
    await expect(page.getByLabel("Price", { exact: true })).toHaveAttribute("readonly", "");
    await expect(page.getByLabel("Price before discount (optional)")).toHaveAttribute("readonly", "");
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/content-package-editor.png`, fullPage: true });
  });

  test("poster: a seeded poster's button reads back as its website action", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/banners");
    await page.getByRole("link", { name: /Heart Care Camp/ }).click();
    await expect(page.getByLabel("What the button does")).toHaveValue("appointment");
    await expect(page.getByLabel("Department chosen for the patient")).toHaveValue("cardiology");
    await expect(page.getByLabel("Show from")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/content-poster-editor.png`, fullPage: true });
  });

  test("insurance: schemes and insurers on one page, each opens its editor", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAdmin(page, "/admin/content/insurance");
    await expect(page.getByRole("heading", { name: "All schemes" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "All insurers" })).toBeVisible();
    await expect(page.getByTestId("content-new-schemes")).toBeVisible();
    await expect(page.getByTestId("content-new-insurers")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("link", { name: /Aarogyasri/ }).click();
    await expect(page.getByLabel("Type")).toHaveValue("government");
    await page.getByRole("link", { name: /All/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/content\/insurance$/);
  });

  test("new sections fit a 390 px phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/admin/content/packages", "/admin/content/faqs", "/admin/content/banners", "/admin/content/insurance"]) {
      await openAdmin(page, path);
      await expect(page.getByRole("grid").first()).toBeVisible();
      await noOverflow(page);
    }
    await openFirst(page, "/admin/content/packages");
    await noOverflow(page);
  });
});
