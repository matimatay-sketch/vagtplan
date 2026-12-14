import { expect, test, type Page } from "@playwright/test";
import { login, users } from "./helpers";

/** Opsætning → Tidsregistrering. */
async function setTimeTracking(
  page: Page,
  opts: { switch: boolean; calendar: boolean; description: "off" | "optional" | "required" },
) {
  await page.goto("/indstillinger/opsaetning");
  const form = page.getByTestId("time-tracking-settings");
  await form.getByLabel(/Skift projekt uden at stemple ud/).setChecked(opts.switch);
  await form.getByLabel(/Kalender til tidsregistrering/).setChecked(opts.calendar);
  await form.getByLabel("Beskrivelse af arbejdet").selectOption(opts.description);
  await form.getByRole("button", { name: "Gem tidsregistrering" }).click();
  await expect(form.getByText("Gemt", { exact: true })).toBeVisible();
}

async function createProject(page: Page, number: string, name: string) {
  await page.goto("/projekter");
  const form = page.getByTestId("project-form");
  await form.getByLabel("Projektnr.").fill(number);
  await form.getByLabel("Projekt", { exact: true }).fill(name);
  await form.getByRole("button", { name: "Opret projekt" }).click();
  await expect(page.getByTestId("project-list")).toContainText(number);
}

/** Stamps out if a registration is open (another test may have left one). */
async function ensureStampedOut(page: Page) {
  const card = page.getByTestId("stamp-card");
  await expect(card.getByTestId("stamp-status")).toBeVisible();
  if (await card.getByRole("button", { name: "Stempl ud" }).isVisible()) {
    await card.getByRole("button", { name: "Stempl ud" }).click();
    await answerReason(page);
    await expect(card.getByRole("button", { name: "Stempl ind" })).toBeVisible();
  }
}

/** Deviation reasons set up by other tests may ask for one: take the first. */
async function answerReason(page: Page) {
  const q = page.getByTestId("stamp-reason");
  if (await q.isVisible({ timeout: 1000 }).catch(() => false)) {
    await q.getByRole("radio").first().check();
    await q.getByRole("button").first().click();
  }
}

test("switch project while stamped in and describe the work", async ({ page }) => {
  const tag = Date.now().toString(36).toUpperCase();
  const a = `TA-${tag}`;
  const b = `TB-${tag}`;
  await login(page, users.admin);
  await createProject(page, a, "Opsætning");
  await createProject(page, b, "Support");

  // Off by default: no description and no switch for the employee.
  await setTimeTracking(page, { switch: false, calendar: false, description: "off" });
  await page.context().clearCookies();
  await login(page, users.young);
  await page.goto("/tid");
  await ensureStampedOut(page);
  const card = page.getByTestId("stamp-card");
  await expect(card.getByTestId("stamp-description")).toHaveCount(0);
  await page.context().clearCookies();

  await login(page, users.admin);
  await setTimeTracking(page, { switch: true, calendar: false, description: "required" });
  await page.context().clearCookies();

  await login(page, users.young);
  await page.goto("/tid");
  // Required: stamping in waits for a description.
  await expect(card.getByRole("button", { name: "Stempl ind" })).toBeDisabled();
  await card.getByTestId("stamp-description").fill(`Opsætning af kasse ${tag}`);
  // Enabled once the page is interactive and the description is written.
  await expect(card.getByRole("button", { name: "Stempl ind" })).toBeEnabled();
  await card.getByLabel(/Kontering: Projekt/).selectOption({ label: `${a} · Opsætning` });
  await card.getByRole("button", { name: "Stempl ind" }).click();
  await answerReason(page);
  await expect(card.getByRole("button", { name: "Stempl ud" })).toBeVisible();
  await expect(card.getByTestId("stamp-current")).toContainText(a);
  await expect(card.getByTestId("stamp-current")).toContainText(`Opsætning af kasse ${tag}`);

  // Switch to the other project without stamping out.
  await card.getByRole("button", { name: "Skift projekt" }).click();
  const sw = card.getByTestId("stamp-switch");
  await sw.getByLabel(/Kontering: Projekt/).selectOption({ label: `${b} · Support` });
  await sw.getByLabel("Beskrivelse").fill(`Hjælp til kunde ${tag}`);
  await sw.getByRole("button", { name: "Skift projekt" }).click();
  await expect(card.getByTestId("stamp-current")).toContainText(b);
  await expect(card.getByTestId("stamp-current")).toContainText(`Hjælp til kunde ${tag}`);
  await expect(card.getByTestId("stamp-status")).toContainText("Stemplet ind");

  await card.getByRole("button", { name: "Stempl ud" }).click();
  await answerReason(page);
  await expect(card.getByRole("button", { name: "Stempl ind" })).toBeVisible();
  await expect(
    page.getByTestId("row-description").filter({ hasText: `Opsætning af kasse ${tag}` }),
  ).toContainText(`Opsætning af kasse ${tag}; Hjælp til kunde ${tag}`);
  await page.context().clearCookies();

  // Back to off, so other tests see the defaults.
  await login(page, users.admin);
  await setTimeTracking(page, { switch: false, calendar: false, description: "off" });
});

function mondayIn(weeks: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 7 * weeks);
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (dow - 1));
  return d.toISOString().slice(0, 10);
}

/** Deviation reasons set up by other tests may be required in the dialog: take the first. */
async function answerDialogReasons(page: Page) {
  const form = page.getByTestId("entry-form");
  for (const select of await form.getByTestId("entry-reasons").locator("select").all())
    await select.selectOption({ index: 1 });
}

/** Saves the registration dialog, choosing a deviation reason when one is asked for. */
async function saveDialog(page: Page) {
  const form = page.getByTestId("entry-form");
  await answerDialogReasons(page);
  // Time without a planned shift needs a written reason.
  const reason = form.locator("#deviation_reason");
  if (!(await reason.inputValue())) await reason.fill("Ekstra opgave");
  await form.getByRole("button", { name: "Gem registrering" }).click();
  await expect(form).toHaveCount(0);
}

/** Drags with the mouse from one point to another in small steps. */
async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
}

const PX_PER_MINUTE = 48 / 60;

/** The grid scrolls to the morning once the page is interactive; measure after that. */
async function calendarReady(page: Page) {
  const grid = page.getByRole("region", { name: "Kalender over registreret tid" });
  await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
}

test("register, move and resize time by dragging blocks in the calendar", async ({ page }) => {
  // A past week (registrations may not be in the future), Saturday morning.
  const week = mondayIn(-3);
  await login(page, users.admin);
  await setTimeTracking(page, { switch: false, calendar: true, description: "off" });
  await page.context().clearCookies();

  await login(page, users.employee);
  await page.goto("/tid");
  await page.getByTestId("open-calendar").click();
  await expect(page).toHaveURL(/\/tid\/kalender/);
  await page.goto(`/tid/kalender?uge=${week}`);
  const saturday = page.getByTestId("calendar-day").nth(5);
  await calendarReady(page);
  const form = page.getByTestId("entry-form");
  // Clear what an earlier run may have left on the day.
  const leftovers = saturday.locator('[data-testid="calendar-block"][data-status="pending"]');
  while ((await leftovers.count()) > 0) {
    const n = await leftovers.count();
    await leftovers.first().getByRole("button").first().click();
    await form.getByRole("button", { name: "Fjern registrering" }).click();
    await expect(leftovers).toHaveCount(n - 1);
  }

  // Draw 07:00–09:00 on Saturday.
  const box = (await saturday.boundingBox())!;
  const x = box.x + box.width / 2;
  await dragBy(page, { x, y: box.y + 7 * 60 * PX_PER_MINUTE + 2 }, 0, 120 * PX_PER_MINUTE);
  await expect(form.getByLabel("Start")).toHaveValue("07:00");
  await expect(form.getByLabel("Slut")).toHaveValue("09:00");
  await saveDialog(page);
  const block = saturday.getByTestId("calendar-block").filter({ hasText: "07:00–09:00" });
  await expect(block).toBeVisible();

  // Move it an hour later.
  const b1 = (await block.boundingBox())!;
  await dragBy(page, { x: b1.x + b1.width / 2, y: b1.y + b1.height / 2 }, 0, 60 * PX_PER_MINUTE);
  if (await form.isVisible({ timeout: 1000 }).catch(() => false)) await saveDialog(page);
  await expect(page.locator("body[data-schedule-saving]")).toHaveCount(0);
  const moved = saturday.getByTestId("calendar-block").filter({ hasText: "08:00–10:00" });
  await expect(moved).toBeVisible();
  await page.reload();
  await calendarReady(page);
  await expect(moved).toBeVisible();

  // Make it half an hour longer from the bottom edge.
  const edge = (await moved.getByTestId("calendar-resize-end").boundingBox())!;
  await dragBy(
    page,
    { x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 },
    0,
    30 * PX_PER_MINUTE,
  );
  if (await form.isVisible({ timeout: 1000 }).catch(() => false)) await saveDialog(page);
  await expect(page.locator("body[data-schedule-saving]")).toHaveCount(0);
  const longer = saturday.getByTestId("calendar-block").filter({ hasText: "08:00–10:30" });
  await page.reload();
  await calendarReady(page);
  await expect(longer).toBeVisible();

  // A click opens it; remove it again.
  await longer.getByRole("button").first().click();
  await form.getByRole("button", { name: "Fjern registrering" }).click();
  await expect(longer).toHaveCount(0);
  await page.context().clearCookies();

  await login(page, users.admin);
  await setTimeTracking(page, { switch: false, calendar: false, description: "off" });
  await page.context().clearCookies();
  // Off: the page says so.
  await login(page, users.employee);
  await page.goto("/tid/kalender");
  await expect(page.getByText(/Kalenderen er ikke slået til/)).toBeVisible();
});
