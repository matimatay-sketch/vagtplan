import { expect, test, type Page } from "@playwright/test";
import { login, openMoreSettings, users } from "./helpers";

const MADS_ID = "50000000-0000-0000-0000-000000000002";
const COMPETENCE = `E2E Kassekursus ${Date.now().toString(36)}`;

/** Monday `weeks` weeks from now (within the four weeks open shifts are shown). */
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

test("an open shift needing a competence: asked for once the employee has it, approved in Aktiviteter", async ({
  page,
}) => {
  test.setTimeout(150_000);
  page.on("dialog", (d) => d.accept());
  const week = mondayIn(3);
  const wednesday = plus(week, 2);

  // The administrator creates a competence.
  await login(page, users.admin);
  await page.goto("/indstillinger/opsaetning");
  const competences = page.getByTestId("competences-card");
  await competences.getByLabel("Ny kompetence").fill(COMPETENCE);
  await competences.getByRole("button", { name: "Opret kompetence" }).click();
  await expect(competences.locator(`li[data-group="${COMPETENCE}"]`)).toBeVisible();

  // An open shift that requires it, published.
  await switchUser(page, users.manager);
  await page.goto(`/vagtplan?uge=${week}`);
  const cell = page.locator(`tr[data-row="Ledige vagter"] td[data-cell$="|${wednesday}"]`);
  await cell.hover();
  await cell.getByRole("button", { name: "Ny vagt" }).click();
  const form = page.getByTestId("shift-form");
  await form.getByLabel("Start").fill("19:00");
  await form.getByLabel("Slut").fill("23:00");
  await form.getByTestId("break-row").first().getByRole("button", { name: "Fjern pause" }).click();
  await openMoreSettings(form);
  await form.getByTestId("competence-picker").getByLabel(COMPETENCE).check();
  await form.getByRole("button", { name: "Gem vagt" }).click();
  await expect(form).toHaveCount(0);
  await page.getByTestId("publish-button").click();
  await page.getByTestId("publish-dialog").getByTestId("confirm-publish").click();
  await expect(page.getByText(/Vagtplanen er offentliggjort/)).toBeVisible();

  // Mads lacks the competence: no button, and the reason.
  await switchUser(page, users.employee);
  await page.goto("/min-vagtplan");
  const shift = page.getByTestId("open-shift").filter({ hasText: "19:00–23:00" });
  await expect(shift.getByTestId("open-shift-competence")).toHaveText(`Du mangler ${COMPETENCE}`);
  await expect(shift.getByTestId("take-open-shift")).toHaveCount(0);

  // The administrator gives it to him.
  await switchUser(page, users.admin);
  await page.goto(`/medarbejdere/${MADS_ID}`);
  const card = page.getByTestId("employee-competences-card");
  await card.getByTestId("add-competence").locator("summary").click();
  await card.getByLabel("Kompetence", { exact: true }).selectOption({ label: COMPETENCE });
  await card.getByRole("button", { name: "Tilføj kompetence" }).click();
  await expect(card.locator(`li[data-competence="${COMPETENCE}"]`)).toBeVisible();

  // Now he can ask for it (Butik wants to approve).
  await switchUser(page, users.employee);
  await page.goto("/min-vagtplan");
  await shift.getByTestId("take-open-shift").click();
  await expect(page.getByText("Din leder har fået besked og svarer snarest.")).toBeVisible();
  await expect(shift).toContainText("Du har bedt om vagten");

  // The leader approves in Aktiviteter.
  await switchUser(page, users.manager);
  await page.goto("/aktiviteter");
  await expect(page.getByTestId("section-tabs")).toBeVisible();
  const request = page
    .getByTestId("open-shift-requests")
    .locator("li")
    .filter({ hasText: "19:00–23:00" });
  await expect(request).toContainText("Mads Medarbejder vil tage vagten");
  await request.getByTestId("approve").click();
  await expect(page.getByText("Vagten er givet til medarbejderen.")).toBeVisible();

  // The shift is now Mads's.
  await switchUser(page, users.employee);
  await page.goto(`/min-vagtplan?uge=${week}`);
  await expect(page.getByTestId("my-shift").filter({ hasText: "19:00–23:00" })).toBeVisible();
});

test("the leader sees today's stamping status", async ({ page }) => {
  await login(page, users.manager);
  await page.goto("/aktiviteter/stemplinger");
  await expect(page.getByRole("heading", { name: "Stemplinger i dag" })).toBeVisible();
  await expect(
    page.getByTestId("section-tabs").getByRole("link", { name: "Stemplinger" }),
  ).toHaveAttribute("aria-current", "page");
});
