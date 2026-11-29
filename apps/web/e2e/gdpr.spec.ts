import { expect, test } from "@playwright/test";
import { login, users } from "./helpers";

const MADS_ID = "50000000-0000-0000-0000-000000000002";

test("an employee downloads their own data, not a colleague's", async ({ page }) => {
  await login(page, users.employee);
  await page.goto("/profil");
  const link = page.getByTestId("download-my-data");
  await expect(link).toHaveAttribute("href", `/medarbejdere/${MADS_ID}/data`);
  const own = await page.request.get(`/medarbejdere/${MADS_ID}/data`);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-disposition"]).toContain("attachment");
  const data = (await own.json()) as { employee: { first_name: string }; time_entries: unknown[] };
  expect(data.employee.first_name).toBe("Mads");
  expect(Array.isArray(data.time_entries)).toBe(true);

  await page.context().clearCookies();
  await login(page, users.young);
  const other = await page.request.get(`/medarbejdere/${MADS_ID}/data`);
  expect(other.status()).toBe(403);
});
