import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Update 72: Business of the Day, under Entrepreneur of the Day in the left panel. Built like that card.
test("members see Business of the Day under Entrepreneur of the Day, with the business, a link to its page and Follow", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  const card = page.locator(".rail").first().locator(".card.botd");
  await expect(card).toBeVisible();
  await expect(card.locator(".motd-badge")).toHaveText("Business of the Day");
  await expect(card.getByRole("heading", { name: "Maple Demo Bakery" }).getByRole("link")).toHaveAttribute("href", "/businesses/maple-demo");
  await expect(card).toContainText("Food & Drink · Bakery");
  await expect(card.locator(".motd-city")).toHaveText("Toronto, ON");
  await expect(card.locator(".botd-rate")).toHaveAttribute("aria-label", "Rated 4.5 out of 5 from 2 reviews");
  await expect(card.locator(".motd-q")).toHaveText("“Small-batch bread and pastry, and wholesale boxes for local cafes.”");
  await expect(card.getByRole("link", { name: "View business" })).toHaveAttribute("href", "/businesses/maple-demo");
  const today = new Date().toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Toronto" });
  await expect(card.locator(".motd-foot")).toHaveText(`${today} · Want your business featured?`);
  await expect(card.getByRole("link", { name: "Want your business featured?" })).toHaveAttribute("href", "/businesses/mine");
  // everything starts at the same left edge, as on Entrepreneur of the Day
  const lefts = await card.locator(".botd-logo, .motd-n, .motd-q, .motd-acts, .motd-foot").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
  // the logo is a rounded square with the first letter when there is no logo
  await expect(card.locator(".botd-logo")).toHaveText("M");
  const follow = card.getByRole("button", { name: "+ Follow" });
  await follow.click();
  await expect(card.getByRole("button", { name: "Following" })).toHaveAttribute("aria-pressed", "true");
});

test("visitors see the card on Home, with + Follow asking them to join", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const card = page.locator(".rail").first().locator(".card.botd");
  await expect(card).toBeVisible();
  await expect(card.getByRole("link", { name: "+ Follow" })).toHaveAttribute("href", "/auth/sign-up");
  await expect(card.getByRole("link", { name: "Want your business featured?" })).toHaveAttribute("href", "/businesses/new");
});

test("on phones the card fits the screen", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/feed", { waitUntil: "networkidle" });
  await expect(page.locator(".card.botd")).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const dark of [false, true]) {
  test(`the card has no serious accessibility problems (${dark ? "dark" : "light"})`, async ({ page, context, baseURL }) => {
    await context.addCookies([memberCookie(baseURL!)]);
    await page.addInitScript((d) => { try { localStorage.setItem("smbhub.theme", d ? "dark" : "light"); } catch {} }, dark);
    await page.goto("/feed", { waitUntil: "networkidle" });
    const r = await new AxeBuilder({ page }).include(".card.botd").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
  });
}

test("the SMB Circle team picks each day's business; members see the team gate", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/team/business-of-the-day", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "This page is for the SMB Circle team" })).toBeVisible();
  await context.clearCookies();
  await context.addCookies([memberCookie(baseURL!, true)]);
  await page.goto("/team/business-of-the-day", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Business of the Day", level: 1 })).toBeVisible();
  const save = page.getByRole("button", { name: "Save pick" });
  await expect(save).toBeDisabled();
  await page.getByLabel("Find a business").fill("legal");
  await page.getByRole("radio", { name: /Asante Demo Legal/ }).check();
  await save.click();
  await expect(page.getByRole("status")).toContainText("Saved. Asante Demo Legal is the Business of the Day on");
  await expect(page.getByText("picked by the team")).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole("link", { name: "Asante Demo Legal" })).toHaveAttribute("href", "/businesses/asante-demo");
  await page.getByRole("button", { name: /Remove the pick for/ }).click();
  await expect(page.getByRole("status")).toContainText("will get an automatic business");
  await expect(page).toHaveTitle(/Business of the Day/);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
});
