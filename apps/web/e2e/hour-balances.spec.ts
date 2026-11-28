import { expect, test } from "@playwright/test";
import { login, unique, users } from "./helpers";

const MADS = "50000000-0000-0000-0000-000000000002";

test("an hour account is set up, adjusted for an employee and shown to them", async ({ page }) => {
  test.slow();
  const name = unique("Flekstimer");
  await login(page, users.admin);
  await page.goto("/indstillinger/opsaetning");
  const card = page.getByTestId("hour-accounts");
  await card.getByLabel("Navn").fill(name);
  await card.getByLabel(/Lønarter/).fill("FLEX");
  await card.getByRole("button", { name: "Opret timekonto" }).click();
  await expect(card.getByText(name)).toBeVisible();

  await page.goto(`/medarbejdere/${MADS}`);
  const balances = page.getByTestId("employee-hour-balances");
  await balances.getByLabel("Konto").selectOption({ label: name });
  await balances.getByLabel(/Timer/).fill("x");
  await balances.getByLabel("Begrundelse").fill("Overført fra gammelt system");
  await balances.getByRole("button", { name: "Bogfør regulering" }).click();
  await expect(balances.getByText("Skriv et antal timer")).toBeVisible();
  await balances.getByLabel(/Timer/).fill("7,5");
  await balances.getByRole("button", { name: "Bogfør regulering" }).click();
  await expect(balances.getByText("Reguleringen er bogført.")).toBeVisible();
  const row = balances.getByRole("row").filter({ hasText: name });
  await expect(row.getByRole("cell").last()).toHaveText("7,5 t");

  await page.context().clearCookies();
  await login(page, users.employee);
  await page.goto("/fravaer");
  await expect(
    page
      .getByTestId("hour-balances")
      .getByRole("row")
      .filter({ hasText: name })
      .getByRole("cell")
      .last(),
  ).toHaveText("7,5 t");

  // Tidy up: the account is deleted again (other tests see their own accounts only).
  await page.context().clearCookies();
  await login(page, users.admin);
  await page.goto("/indstillinger/opsaetning");
  await page.getByRole("button", { name: `Slet timekonto: ${name}` }).click();
  await expect(page.getByTestId("hour-accounts").getByText(name)).toHaveCount(0);
});
