import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { login, users } from "./helpers";

/** RFC 6238 code (SHA-1, 30 s, 6 digits) from a base32 secret. */
function totp(secret: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test.slow();

const LISE = "10000000-0000-0000-0000-000000000002";

/** Removes the leader's authenticator apps (Auth admin API), so a failed run cannot leave one. */
test.beforeAll(async () => {
  const local = Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .split("\n")
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? local.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? local.SUPABASE_SECRET_KEY;
  const headers = { apikey: key!, Authorization: `Bearer ${key}` };
  const res = await fetch(`${url}/auth/v1/admin/users/${LISE}/factors`, { headers });
  const factors = (await res.json()) as { id: string }[];
  for (const f of Array.isArray(factors) ? factors : [])
    await fetch(`${url}/auth/v1/admin/users/${LISE}/factors/${f.id}`, {
      method: "DELETE",
      headers,
    });
});

async function requireForLeder(page: Page, on: boolean) {
  await page.goto("/indstillinger/rettigheder");
  await page.getByRole("link", { name: /^Leder/ }).click();
  await expect(page).toHaveURL(/profil=/);
  await expect(page.getByRole("heading", { name: /^Leder/ })).toBeVisible();
  const form = page.getByTestId("mfa-requirement");
  const box = form.getByRole("checkbox", { name: /Kræv totrinsbekræftelse/ });
  if (on) await box.check();
  else await box.uncheck();
  await form.getByRole("button", { name: "Gem krav om totrinsbekræftelse" }).click();
  await expect(form.getByText("Gemt")).toBeVisible({ timeout: 15_000 });
}

test("a profile that requires two-step login sends its users to set it up", async ({ browser }) => {
  const admin = await browser.newPage();
  await login(admin, users.admin);
  await requireForLeder(admin, true);

  const leder = await browser.newPage();
  await leder.goto("/login");
  await leder.getByLabel("E-mail").fill(users.manager);
  await leder.getByLabel("Adgangskode").fill("Demo1234!");
  await leder.getByRole("button", { name: "Log ind", exact: true }).click();
  await expect(leder).toHaveURL(/\/totrin/);
  // The rights wait for the second step.
  await leder.goto("/vagtplan");
  await expect(leder).toHaveURL(/\/totrin/);

  await leder.getByRole("button", { name: "Opsæt godkendelsesapp" }).click();
  const secret = (await leder.getByTestId("mfa-secret").textContent())!.trim();
  await leder.getByLabel("Kode fra appen").fill("000000");
  await leder.getByRole("button", { name: "Bekræft kode" }).click();
  await expect(leder.getByText("Koden passer ikke")).toBeVisible();
  await leder.getByLabel("Kode fra appen").fill(totp(secret));
  await leder.getByRole("button", { name: "Bekræft kode" }).click();
  await expect(leder).toHaveURL(/\/oversigt/);
  await leder.goto("/vagtplan");
  await expect(leder).toHaveURL(/\/vagtplan/);

  // While the profile requires it, it cannot be switched off.
  await leder.goto("/profil");
  await expect(leder.getByTestId("mfa-status")).toContainText("slået til");
  await expect(leder.getByText("Din profil kræver totrinsbekræftelse")).toBeVisible();

  await requireForLeder(admin, false);
  await leder.reload({ waitUntil: "networkidle" });
  await leder.getByRole("button", { name: "Slå totrinsbekræftelse fra" }).click();
  await expect(leder.getByTestId("mfa-status")).toContainText("Totrinsbekræftelse er slået fra.");
});

async function setPolicy(page: Page, min: string, mixed: boolean) {
  await page.goto("/indstillinger/opsaetning");
  const card = page.getByTestId("password-policy");
  await card.getByLabel("Mindste længde (tegn)").fill(min);
  const box = card.getByRole("checkbox", { name: "Kræv både bogstaver og tal" });
  if (mixed) await box.check();
  else await box.uncheck();
  await card.getByRole("button", { name: "Gem regler for adgangskoder" }).click();
  await expect(card.getByText("Gemt")).toBeVisible({ timeout: 15_000 });
}

test("a user sets a password under the company's rules", async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, users.young);
  await page.goto("/profil");
  await expect(page.getByText("Mindst 10 tegn med både bogstaver og tal.")).toBeVisible();
  await page.getByLabel("Ny adgangskode").fill("Demo1234!");
  await page.getByLabel("Gentag adgangskoden").fill("Demo1234!");
  await page.getByRole("button", { name: "Gem adgangskode" }).click();
  await expect(page.getByText("Adgangskoden skal være mindst 10 tegn.")).toBeVisible();

  // The company lowers the bar; the demo password (kept for the other tests) is then fine.
  const admin = await browser.newPage();
  await login(admin, users.admin);
  await setPolicy(admin, "8", false);
  await page.reload();
  await expect(page.getByText("Mindst 8 tegn.")).toBeVisible();
  await page.getByLabel("Ny adgangskode").fill("Demo1234!");
  await page.getByLabel("Gentag adgangskoden").fill("Demo1234?");
  await page.getByRole("button", { name: "Gem adgangskode" }).click();
  await expect(page.getByText("De to adgangskoder er ikke ens.")).toBeVisible();
  // The form is emptied after a submit.
  await page.getByLabel("Ny adgangskode").fill("Demo1234!");
  await page.getByLabel("Gentag adgangskoden").fill("Demo1234!");
  await page.getByRole("button", { name: "Gem adgangskode" }).click();
  await expect(page.getByText("Vælg en anden adgangskode")).toBeVisible();
  // A new one, then back to the demo password the other tests use.
  for (const pw of ["Ung12345!", "Demo1234!"]) {
    await page.getByLabel("Ny adgangskode").fill(pw);
    await page.getByLabel("Gentag adgangskoden").fill(pw);
    await page.getByRole("button", { name: "Gem adgangskode" }).click();
    await expect(page.getByText("Adgangskoden er gemt.")).toBeVisible();
    await page.reload();
  }
  await setPolicy(admin, "10", true);
});
