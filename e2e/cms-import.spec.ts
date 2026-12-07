import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { memberCookie } from "./personas";
import { goodRow, makeWorkbook } from "../tests/unit/fixtures/xlsx";

// CMS bulk company import, against the mock database (e2e/mock-import.mjs). The server runs with the mock's service key.
const MOCK = "http://127.0.0.1:54398";
type State = {
  users: { id: string; email: string; password: string | null; app_metadata: Record<string, unknown> }[];
  companies: { slug: string; status: string }[];
  owner_setup_links: { token_hash: string; used_at: string | null }[];
  import_jobs: { status: string; error: string | null }[];
  import_rows: { status: string }[];
  emails: number;
};
const state = async (): Promise<State> => (await fetch(`${MOCK}/__import`)).json();

test.describe.configure({ mode: "serial" });
test.beforeEach(async () => {
  await fetch(`${MOCK}/__import?reset=1`);
});

async function upload(page: Page, rows: Record<string, unknown>[]) {
  await page.goto("/cms/businesses/import", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Import companies from Excel", level: 1 })).toBeVisible();
  const buffer = await makeWorkbook(rows);
  await page.locator('input[type="file"]').setInputFiles({ name: "companies.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByRole("heading", { name: "Check results" })).toBeVisible();
}

test("an admin uploads a valid 3-row file, sees the preview, imports, and gets 3 set-up links; no email is sent", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, true)]);
  await upload(page, [goodRow(1), goodRow(2), goodRow(3)]);
  await expect(page.getByText("3 ready, 0 need fixing, 0 warnings")).toBeVisible();
  await expect(page.getByRole("cell", { name: "priya2@maplebakery.ca" })).toBeVisible();
  await page.getByRole("button", { name: "Import 3 companies" }).click();
  await expect(page.getByText("Create 3 accounts and 3 business pages? No emails will be sent.")).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();

  await expect(page.getByRole("heading", { name: "3 companies imported" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("These set-up links are shown only now. Copy or download them before you leave this page. Each works once, within 14 days.")).toBeVisible();
  const links = await page.locator("code").allTextContents();
  expect(links).toHaveLength(3);
  for (const l of links) expect(l).toMatch(/\/auth\/setup\?t=[A-Za-z0-9_-]{43}$/);
  await expect(page.getByRole("link", { name: "Maple Bakery 1" })).toHaveAttribute("href", /\/businesses\/maple-bakery-1$/);

  const s = await state();
  expect(s.users.map((u) => u.email)).toEqual(["priya1@maplebakery.ca", "priya2@maplebakery.ca", "priya3@maplebakery.ca"]);
  expect(s.users.every((u) => u.password === null)).toBe(true); // nobody but the owner ever sets a password
  expect(s.companies.map((c) => c.status)).toEqual(["published", "published", "published"]);
  expect(s.import_jobs[0].status).toBe("done");
  expect(s.import_rows.map((r) => r.status)).toEqual(["linked", "linked", "linked"]);
  // only hashes are stored, never the token in the link
  const tokens = links.map((l) => l.split("t=")[1]);
  for (const t of tokens) expect(JSON.stringify(s)).not.toContain(t);
  expect(s.emails).toBe(0);
});

test("a file with one bad row shows the problem cell, keeps Import disabled, and the problems CSV downloads", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, true)]);
  await upload(page, [goodRow(1), goodRow(2, { province: "Ontario" })]);
  await expect(page.getByText("1 ready, 1 needs fixing, 0 warnings")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Show only rows with problems" })).toBeChecked();
  await expect(page.getByText("Province must be a two-letter code such as ON.")).toBeVisible();
  const bad = page.locator("[aria-describedby]").filter({ hasText: "Toronto, Ontario" });
  await expect(bad).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Import 1 company" })).toBeDisabled();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download problems (CSV)" }).click()]);
  expect(download.suggestedFilename()).toBe("import-problems.csv");
  const text = await (await download.createReadStream())!.toArray().then((c) => Buffer.concat(c).toString());
  expect(text.split("\r\n")[0]).toBe("Row,Column,Problem,Value");
  expect(text).toContain("3,Province,Province must be a two-letter code such as ON.,Ontario");
  expect((await state()).import_jobs).toHaveLength(0);
});

test("a moderator opening the import page sees Admins only", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, true, undefined, { mod: true })]);
  await page.goto("/cms/businesses/import", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Admins only. Ask an admin to import companies.")).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});

test("rollback: account creation fails on row 2, the page shows Import undone, and no users are left", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, true)]);
  await fetch(`${MOCK}/__import_fail?email=priya2@maplebakery.ca`);
  await upload(page, [goodRow(1), goodRow(2), goodRow(3)]);
  await page.getByRole("button", { name: "Import 3 companies" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Import undone: Row 3: this email signed up a moment ago.")).toBeVisible({ timeout: 20_000 });
  const s = await state();
  expect(s.users).toEqual([]);
  expect(s.companies).toEqual([]);
  expect(s.import_jobs[0].status).toBe("rolled_back");
});

test("an imported owner opens their link, must tick the Terms, sets a password, and the same link then shows the expired message", async ({ page, context, baseURL, browser }) => {
  await context.addCookies([memberCookie(baseURL!, true)]);
  await upload(page, [goodRow(1)]);
  await page.getByRole("button", { name: "Import 1 company" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "1 company imported" })).toBeVisible({ timeout: 20_000 });
  const link = (await page.locator("code").first().textContent())!;
  const path = new URL(link).pathname + new URL(link).search;

  const owner = await (await browser.newContext({ baseURL })).newPage();
  await owner.goto(path, { waitUntil: "domcontentloaded" });
  await expect(owner.getByRole("heading", { name: "Welcome, Priya" })).toBeVisible();
  await expect(owner.getByText("priya1@maplebakery.ca")).toBeVisible();
  await owner.getByLabel("Password", { exact: true }).fill("Bakery-ovens-2026");
  await owner.getByLabel("Type it again").fill("Bakery-ovens-2026");
  await expect(owner.getByRole("checkbox", { name: /newsletter/ })).not.toBeChecked();
  await owner.getByRole("button", { name: "Set my password" }).click();
  await expect(owner.getByText("Please tick the box to agree to the Terms and Community guidelines.")).toBeVisible();
  expect((await state()).users[0].password).toBeNull();

  await owner.getByRole("checkbox", { name: /I agree to the Terms/ }).check();
  await owner.getByRole("button", { name: "Set my password" }).click();
  await expect(owner).toHaveURL(/\/auth\/login\?notice=setup-done/, { timeout: 20_000 });
  await expect(owner.getByText("Your password is set. Log in to see your business page.")).toBeVisible();
  await expect(owner.locator("#em")).toHaveValue("priya1@maplebakery.ca");
  const s = await state();
  expect(s.users[0].password).toBe("set");
  expect(s.owner_setup_links[0].used_at).not.toBeNull();

  await owner.goto(path, { waitUntil: "domcontentloaded" });
  await expect(owner.getByText("This link has expired or was already used. Ask the SMB Circle team for a new one.")).toBeVisible();
  await expect(owner.getByRole("button", { name: "Set my password" })).toHaveCount(0);
  await owner.context().close();
});

for (const width of [1280, 390]) {
  test(`the import page fits a ${width} px screen and passes the accessibility check`, async ({ page, context, baseURL }) => {
    await context.addCookies([memberCookie(baseURL!, true)]);
    await page.setViewportSize({ width, height: 900 });
    await upload(page, [goodRow(1), goodRow(2, { province: "Ontario" })]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}
