import { expect, test as setup } from "@playwright/test";
import { ROLES, signIn, stateFile, type RoleName } from "./helpers";

/** Each role signs in once through the real login screen; its session is reused by the specs. */
const LANDING: Record<RoleName, RegExp> = {
  super: /\/admin$/,
  editor: /\/admin\/content\/doctors$/,
  desk: /\/admin\/appointments$/,
  viewer: /\/admin$/,
};

for (const role of Object.keys(ROLES) as RoleName[]) {
  setup(`sign in as ${role} (password, then the demo code) and land on its start page`, async ({ page }) => {
    setup.setTimeout(200_000);
    await signIn(page, ROLES[role]);
    await expect(page).toHaveURL(LANDING[role]);
    await expect(page.getByTestId("topbar")).toBeVisible();
    await page.context().storageState({ path: stateFile(role) });
  });
}
