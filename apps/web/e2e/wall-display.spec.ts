import { expect, test } from "@playwright/test";
import { login, unique, users } from "./helpers";

test("a leader makes a wall display link that works without login and can stop it", async ({
  page,
  browser,
}) => {
  test.slow();
  const name = unique("Personalerum");
  await login(page, users.manager);
  await page.goto("/vagtplan/skaerme");
  await page.getByLabel("Navn på skærmen").fill(name);
  await page.getByLabel("Afdeling").selectOption({ label: "Butik" });
  await page.getByRole("button", { name: "Lav vægskærm" }).click();
  const link = page.getByRole("textbox", { name: "Dagsvisning" });
  await expect(link).toBeVisible();
  const url = await link.inputValue();
  expect(url).toMatch(/\/skaerm\/[0-9a-f]{48}$/);

  // A screen without anyone logged in.
  const screen = await browser.newPage();
  await screen.goto(url);
  await expect(screen.getByRole("heading", { level: 1, name: "Butik" })).toBeVisible();
  await expect(screen.getByRole("heading", { name: /På vagt nu/ })).toBeVisible();
  await screen.getByRole("link", { name: "Ugen" }).click();
  await expect(screen).toHaveURL(/visning=uge/);
  await expect(screen.getByTestId("wall-week").getByRole("region")).toHaveCount(7);

  await page.reload();
  const row = page.getByTestId("wall-display-row").filter({ hasText: name });
  await row.getByRole("button", { name: "Stop vægskærm" }).click();
  await expect(row).toHaveCount(0);
  await screen.goto(url);
  await expect(screen.getByText("virker ikke længere")).toBeVisible();
});
