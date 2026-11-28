import { expect, test } from "@playwright/test";
import { login, users } from "./helpers";

test("an employee offers extra work and the planner sees it on the schedule", async ({ page }) => {
  test.slow();
  await login(page, users.employee);
  await page.goto("/profil", { waitUntil: "networkidle" });
  const card = page.getByTestId("extra-work-card");
  await card.getByLabel("Jeg vil gerne have flere vagter").check();
  await card.getByLabel(/Højst ekstra timer/).fill("100");
  await card.getByRole("button", { name: "Gem ønske om ekstravagter" }).click();
  await expect(card.getByText("Skriv et antal timer mellem 0,5 og 50.")).toBeVisible();
  await card.getByLabel(/Højst ekstra timer/).fill("7,5");
  await card.getByRole("button", { name: "Gem ønske om ekstravagter" }).click();
  await expect(card.getByText("Dit ønske er gemt.")).toBeVisible();

  await page.context().clearCookies();
  await login(page, users.manager);
  await page.goto("/vagtplan");
  const chip = page.locator('tr[data-row^="Mads"]').getByTestId("extra-work-chip");
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute("title", /højst 7,5 timer/);

  // Back to how it was.
  await page.context().clearCookies();
  await login(page, users.employee);
  await page.goto("/profil");
  await card.getByLabel("Jeg vil gerne have flere vagter").uncheck();
  await card.getByRole("button", { name: "Gem ønske om ekstravagter" }).click();
  await expect(card.getByText("Dit ønske er gemt.")).toBeVisible();
});
