import { expect, test, type Page } from "@playwright/test";
import { login, users } from "./helpers";

async function setOption(page: Page, option: string, on: boolean) {
  await page.goto("/indstillinger/opsaetning");
  const row = page.getByTestId(`option-${option}`);
  const status = row.getByTestId(`option-${option}-status`);
  if ((await status.textContent()) !== (on ? "Slået til" : "Slået fra")) {
    await row.getByRole("button", { name: on ? /^Slå til/ : /^Slå fra/ }).click();
    await expect(status).toHaveText(on ? "Slået til" : "Slået fra");
  }
}

const isoIn = (days: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

test("km from addresses: off by default, the route through the stops when turned on", async ({
  page,
}) => {
  await login(page, users.employee);
  await page.goto("/koersel");
  await expect(page.getByTestId("calculate-km")).toHaveCount(0);
  await page.context().clearCookies();

  await login(page, users.admin);
  await setOption(page, "mileage_routing_enabled", true);
  await page.context().clearCookies();

  try {
    await login(page, users.employee);
    await page.goto("/koersel");
    const trip = page.getByTestId("trip-form");
    await trip.getByRole("button", { name: "Beregn km" }).click();
    await expect(trip.getByTestId("route-result")).toHaveText(
      "Udfyld fra og til, før km kan beregnes.",
    );
    await trip.getByLabel("Fra (adresse)").fill("Hovedgaden 1, Vejle");
    await trip.getByLabel("Til (adresse)").fill("Industrivej 9, Aarhus");
    await trip.getByRole("button", { name: "Tilføj stop" }).click();
    await trip.getByLabel("Stop 1").fill("Havnevej 3, Horsens");
    await trip.getByRole("button", { name: "Beregn km" }).click();
    // The mock: 12,3 km per leg, two legs.
    await expect(trip.getByLabel("Km")).toHaveValue("24,6");
    await expect(trip.getByTestId("route-result")).toHaveText("Ruten er 24,6 km i bil.");
    await trip.getByLabel("Stop 1").fill("Ukendt sted");
    await trip.getByRole("button", { name: "Beregn km" }).click();
    await expect(trip.getByTestId("route-result")).toContainText("Ruten kunne ikke findes");
  } finally {
    await page.context().clearCookies();
    await login(page, users.admin);
    await setOption(page, "mileage_routing_enabled", false);
  }
});

test("the bell: the approver hears about an absence request, read once opened", async ({
  page,
}) => {
  const day = isoIn(200 + Math.floor(Math.random() * 150));
  await login(page, users.employee);
  await page.goto("/fravaer");
  const form = page.getByTestId("absence-request-form");
  await form.getByLabel("Type").selectOption({ label: "Ferie" });
  await form.getByLabel("Fra").fill(day);
  await form.getByLabel("Til").fill(day);
  await form.getByRole("button", { name: "Send ansøgning" }).click();
  await expect(page.getByText("Ansøgningen er sendt.")).toBeVisible();
  await page.context().clearCookies();

  await login(page, users.manager);
  const bell = page.getByTestId("bell").filter({ visible: true });
  await expect(bell.getByTestId("bell-count")).toBeVisible();
  await bell.click();
  const list = page.getByTestId("bell-list");
  const item = list.locator("[data-unread]").filter({ hasText: "har søgt ferie" }).first();
  await expect(item).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByTestId("bell").filter({ visible: true }).click();
  await expect(page.getByTestId("bell-list").locator("[data-unread]")).toHaveCount(0);
  await expect(page.getByTestId("bell-list")).toContainText("har søgt ferie");
});

test("the bell can be turned off", async ({ page }) => {
  await login(page, users.admin);
  await setOption(page, "notification_bell_enabled", false);
  try {
    await expect(page.getByTestId("bell")).toHaveCount(0);
  } finally {
    await setOption(page, "notification_bell_enabled", true);
  }
  await expect(page.getByTestId("bell").filter({ visible: true })).toBeVisible();
});
