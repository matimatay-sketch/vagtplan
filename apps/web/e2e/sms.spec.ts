import { expect, test, type Page } from "@playwright/test";
import { login, users } from "./helpers";

const MOCK = "http://127.0.0.1:4545";
const CARL = "50000000-0000-0000-0000-000000000004";

type Sms = { to: string; sender: string; text: string };
const smsesTo = async (page: Page, to: string): Promise<Sms[]> =>
  ((await (await page.request.get(`${MOCK}/__smses`)).json()) as Sms[]).filter((s) => s.to === to);

async function setSms(page: Page, on: boolean) {
  await page.goto("/indstillinger/opsaetning");
  const card = page.getByTestId("sms-settings");
  const box = card.getByLabel("Send SMS", { exact: true });
  if (on) await box.check();
  else await box.uncheck();
  await card.getByLabel(/Afsendernavn/).fill("Butikken");
  await card.getByRole("button", { name: "Gem SMS-indstillinger" }).click();
  await expect(card.getByText("Gemt")).toBeVisible();
}

test("a leader sends a login link on SMS to an employee without e-mail", async ({ page }) => {
  test.slow();
  await login(page, users.admin);
  await page.goto("/indstillinger/opsaetning");
  const card = page.getByTestId("sms-settings");
  await card.getByLabel(/Afsendernavn/).fill("Café & co");
  await card.getByRole("button", { name: "Gem SMS-indstillinger" }).click();
  await expect(card.getByText("Brug højst 11 bogstaver")).toBeVisible();
  await setSms(page, true);

  await page.goto(`/medarbejdere/${CARL}`);
  await page.getByLabel("Telefon").fill("22 33 44 55");
  await page.getByRole("button", { name: "Gem stamdata" }).click();
  await expect(page.getByText("Gemt").first()).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Send login på SMS" }).click();
  await expect(page.getByText("Login-linket er sendt på SMS.")).toBeVisible();

  const [sms] = await smsesTo(page, "4522334455");
  expect(sms!.sender).toBe("Butikken");
  expect(sms!.text).toContain("Demo Købmand");
  const link = sms!.text.match(/https?:\/\/\S+/)![0];

  // Carl opens the link on his phone and is logged in.
  const phone = await page.context().browser()!.newPage();
  await phone.goto(link);
  await expect(phone).toHaveURL(/\/oversigt/);
  await phone.close();

  await setSms(page, false);
});

test("a new message is sent on SMS without its text, and the employee can turn it off", async ({
  page,
}) => {
  test.slow();
  await login(page, users.admin);
  await setSms(page, true);
  const MADS = "50000000-0000-0000-0000-000000000002";
  await page.goto(`/medarbejdere/${MADS}`);
  await page.getByLabel("Telefon").fill("+45 87 65 43 21");
  await page.getByRole("button", { name: "Gem stamdata" }).click();
  await expect(page.getByText("Gemt").first()).toBeVisible();

  // The leader writes to Mads.
  await page.context().clearCookies();
  await login(page, users.manager);
  await page.goto("/beskeder/ny");
  await page.getByLabel("Mads Medarbejder").check();
  await page.getByLabel("Besked", { exact: true }).fill("Hemmelig tekst om vagten");
  await page.getByRole("button", { name: "Send besked" }).click();
  await expect(page).toHaveURL(/\/beskeder\/[0-9a-f-]{36}$/);
  await expect.poll(async () => (await smsesTo(page, "4587654321")).length).toBeGreaterThan(0);
  const [sms] = await smsesTo(page, "4587654321");
  expect(sms!.text).not.toContain("Hemmelig");
  expect(sms!.text).toContain("http");

  // Mads turns message SMS off on Profil.
  await page.context().clearCookies();
  await login(page, users.employee);
  await page.goto("/profil", { waitUntil: "networkidle" });
  const prefs = page.getByTestId("sms-preferences");
  await prefs.getByLabel("SMS om nye beskeder").uncheck();
  await expect(prefs.getByLabel("SMS om nye beskeder")).not.toBeChecked();
  await page.reload();
  await expect(
    page.getByTestId("sms-preferences").getByLabel("SMS om nye beskeder"),
  ).not.toBeChecked();
  await page.getByTestId("sms-preferences").getByLabel("SMS om nye beskeder").check();

  await page.context().clearCookies();
  await login(page, users.admin);
  await setSms(page, false);
});
