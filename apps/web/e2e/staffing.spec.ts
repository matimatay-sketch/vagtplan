import { expect, test } from "@playwright/test";
import { login, users } from "./helpers";

function mondayIn(weeks: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 7 * weeks);
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (dow - 1));
  return d.toISOString().slice(0, 10);
}

test("a staffing need shows where the plan falls short", async ({ page }) => {
  test.slow();
  await login(page, users.manager);
  await page.goto("/vagtplan/bemanding");
  await page.getByLabel("Ugedag").selectOption({ label: "Mandag" });
  await page.getByLabel("Fra").fill("07:00");
  await page.getByLabel("Til").fill("07:00");
  await page.getByRole("button", { name: "Tilføj behov" }).click();
  await expect(page.getByText("Fra og til må ikke være det samme tidspunkt.")).toBeVisible();
  await page.getByLabel("Til").fill("15:00");
  await page.getByLabel("Antal").fill("3");
  await page.getByRole("button", { name: "Tilføj behov" }).click();
  const monday = page.getByTestId("staffing-1");
  await expect(monday.getByText("07:00–15:00")).toBeVisible();

  // An empty week far ahead: nobody is planned.
  await page.goto(`/vagtplan?uge=${mondayIn(44)}`);
  const header = page.getByTestId("week-board").locator("thead");
  await expect(header.getByTestId("staffing").first()).toContainText("Mangler 3 07:00–15:00");

  await page.goto("/vagtplan/bemanding");
  await monday
    .getByRole("listitem")
    .filter({ hasText: "07:00–15:00" })
    .getByRole("button", { name: "Slet behov" })
    .click();
  await expect(monday.getByText("07:00–15:00")).toHaveCount(0);
});

test("the planned week's wage cost is estimated with the pay rules", async ({ page }) => {
  test.slow();
  const week = mondayIn(45);
  const d = new Date(`${week}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 2);
  const wednesday = d.toISOString().slice(0, 10);
  await login(page, users.manager);
  await page.goto(`/vagtplan?uge=${week}`);
  const cell = page.locator(`tr[data-row^="Mads"] td[data-cell$="|${wednesday}"]`);
  await cell.hover();
  await cell.getByRole("button", { name: "Ny vagt" }).click();
  const form = page.getByTestId("shift-form");
  await form.getByLabel("Start").fill("08:00");
  await form.getByLabel("Slut").fill("16:00");
  await form.getByRole("button", { name: "Gem vagt" }).click();
  await expect(form).toHaveCount(0);

  await page.getByRole("button", { name: "Anslå lønomkostning" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("wage-cost-total")).not.toHaveText(/^0,00/);
  const row = dialog.getByRole("row").filter({ hasText: /onsdag/i });
  await expect(row).not.toContainText("0,00");
  await expect(dialog.getByText("1 medarbejder er regnet med.")).toBeVisible();
});
