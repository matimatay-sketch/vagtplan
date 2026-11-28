import { expect, test, type Page } from "@playwright/test";
import { login, users } from "./helpers";

/** Monday `weeks` weeks from now. */
function mondayIn(weeks: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 7 * weeks);
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (dow - 1));
  return d.toISOString().slice(0, 10);
}
const plus = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function switchUser(page: Page, email: string) {
  await page.context().clearCookies();
  await login(page, email);
}

test("an employee asks to leave early; the leader approves in Aktiviteter and the plan follows", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const week = mondayIn(4);
  const thursday = plus(week, 3);

  await login(page, users.manager);
  await page.goto(`/vagtplan?uge=${week}`);
  const cell = page.locator(`tr[data-row="Mads Medarbejder"] td[data-cell$="|${thursday}"]`);
  await cell.hover();
  await cell.getByRole("button", { name: "Ny vagt" }).click();
  const form = page.getByTestId("shift-form");
  await form.getByLabel("Start").fill("12:00");
  await form.getByLabel("Slut").fill("20:00");
  await form.getByTestId("break-row").first().getByRole("button", { name: "Fjern pause" }).click();
  await form.getByRole("button", { name: "Gem vagt" }).click();
  await expect(form).toHaveCount(0);
  await page.getByTestId("publish-button").click();
  await page.getByTestId("publish-dialog").getByTestId("confirm-publish").click();
  await expect(page.getByText(/Vagtplanen er offentliggjort/)).toBeVisible();

  // Mads asks to go at 17.
  await switchUser(page, users.employee);
  await page.goto(`/min-vagtplan?uge=${week}`);
  const shift = page.getByTestId("my-shift").filter({ hasText: "12:00–20:00" });
  await shift.getByTestId("shift-request").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Bed om andre tider").check();
  await dialog.getByLabel("Slut").fill("17:00");
  await dialog.getByLabel("Begrundelse").fill("Forældremøde");
  await dialog.getByRole("button", { name: "Send anmodning" }).click();
  await expect(page.getByText("Din leder har fået din anmodning om andre tider.")).toBeVisible();
  await expect(shift.getByTestId("shift-request-pending")).toBeVisible();

  // The leader approves.
  await switchUser(page, users.manager);
  await page.goto("/aktiviteter");
  const request = page
    .getByTestId("shift-requests")
    .locator("li")
    .filter({ hasText: "Forældremøde" });
  await expect(request).toContainText("vil ændre vagten til 12:00–17:00");
  await request.getByTestId("approve").click();
  await expect(
    page.getByText("Anmodningen er godkendt, og vagtplanen er opdateret."),
  ).toBeVisible();

  await switchUser(page, users.employee);
  await page.goto(`/min-vagtplan?uge=${week}`);
  await expect(page.getByTestId("my-shift").filter({ hasText: "12:00–17:00" })).toBeVisible();
});
