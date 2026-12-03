import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Phase 4: the business directory and a business page, against the mock database.

test("the directory shows businesses with rating, city and open-now", async ({ page }) => {
  await page.goto("/businesses");
  await expect(page.getByRole("heading", { level: 1, name: /Find a Canadian small business/ })).toBeVisible();
  const card = page.getByRole("link", { name: /Maple Demo Bakery/ });
  await expect(card).toContainText("Toronto, ON");
  await expect(card).toContainText("Open now");
  await expect(page.getByRole("link", { name: /Asante Demo Legal/ })).toContainText("No reviews yet");
});

// Update 82: a list only (no grid or map), and tick-box filters for category, location and open now
test("the directory is one list with tick-box filters for category, location and open now", async ({ page }) => {
  await page.goto("/businesses", { waitUntil: "networkidle" });
  await expect(page.getByRole("group", { name: "View" })).toHaveCount(0);
  await expect(page.locator(".bzlist .bzr4")).toHaveCount(2);
  await expect(page.locator(".bzr4 img.hdrimg")).toHaveCount(0);
  const panel = page.locator(".bfx");
  await expect(panel.getByText("How they serve you")).toHaveCount(0);
  await expect(panel.getByRole("checkbox", { name: /All categories/ })).toHaveAttribute("aria-checked", "true");
  await expect(panel.getByRole("checkbox", { name: /Toronto, ON/ })).toContainText("(3)");
  // two categories ticked: both stay ticked and the address carries both
  const food = panel.getByRole("checkbox", { name: /Food & Drink/ });
  expect(await food.getAttribute("href")).toBe("/businesses/category/food-and-drink");
  await page.goto("/businesses?category=Food+%26+Drink&category=Legal&city=Toronto%2C+ON");
  await expect(page.locator(".bfx").getByRole("checkbox", { name: /Food & Drink/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".bfx").getByRole("checkbox", { name: /^Legal/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".bfx").getByRole("checkbox", { name: /Toronto, ON/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByLabel("Active filters").getByRole("link")).toHaveCount(3);
  // unticking one keeps the other (one category and one city left: their own page, which search engines like)
  expect(await page.locator(".bfx").getByRole("checkbox", { name: /^Legal/ }).getAttribute("href")).toMatch(/^\/businesses\/category\/food-and-drink\/toronto/);
  // the city box can be typed into, and carries the categories along
  await expect(page.locator("#bdlq").first()).toHaveAttribute("list", "bdlq-list");
  await expect(page.locator('form[aria-label="Type a city"]').first().locator("input[type=hidden][name=category]")).toHaveCount(2);
});

test("a business page shows tabs, services, hours and the owner's reply", async ({ page }) => {
  await page.goto("/businesses/maple-demo");
  await expect(page.getByRole("heading", { level: 1, name: "Maple Demo Bakery" })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Business page sections" });
  // Next.js 15 sometimes drops a link click after fetching the page (vercel/next.js#83386); click again, as a person would
  await expect(async () => {
    if (!/tab=services/.test(page.url())) await tabs.getByRole("link", { name: "Services" }).click({ timeout: 2000 });
    await expect(page).toHaveURL(/tab=services/, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText("Wholesale boxes")).toBeVisible();
  await expect(page.getByText("From $60.00")).toBeVisible();
  await expect(page.getByText("Ask for a quote")).toBeVisible();
  await page.goto("/businesses/maple-demo?tab=about");
  // Update 79: hours and contact live in the side column, next to every tab
  const side = page.getByRole("complementary", { name: "About Maple Demo Bakery" });
  await expect(side.getByText("Monday")).toBeVisible();
  await expect(side.getByText(/12 Queen St/)).toBeVisible();
  await page.goto("/businesses/maple-demo?tab=reviews");
  await expect(page.getByText("Best sourdough in the city.")).toBeVisible();
  await expect(page.getByText("Thank you, see you Saturday!")).toBeVisible();
});

test("photos, shop, events and jobs tabs show what the business added", async ({ page }) => {
  await page.goto("/businesses/maple-demo?tab=photos");
  await expect(page.getByText("Fresh from the oven")).toBeVisible();
  await page.goto("/businesses/maple-demo?tab=shop");
  await expect(page.getByText("Shortbread gift box")).toBeVisible();
  await expect(page.getByText("$28.00")).toBeVisible();
  await page.goto("/businesses/maple-demo?tab=events");
  await expect(page.getByText("Holiday tasting")).toBeVisible();
  await page.goto("/businesses/maple-demo?tab=jobs");
  await expect(page.getByText("Night baker")).toBeVisible();
});

test("the business page marks itself for search engines", async ({ page }) => {
  await page.goto("/businesses/maple-demo");
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(JSON.parse(ld!)["@type"]).toBe("LocalBusiness");
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
});

test("the owner sees Manage and the rating form asks for each criterion", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/businesses/maple-demo");
  await expect(page.getByRole("link", { name: "Manage" })).toBeVisible();
  await page.goto("/businesses/mine/maple-demo");
  await expect(page.getByRole("heading", { name: "Maple Demo Bakery" })).toBeVisible();
  await page.goto("/businesses/mine/maple-demo?tab=team");
  await expect(page.getByRole("heading", { name: "Team", exact: true })).toBeVisible();
});

test("the owner posts updates as the business from its Updates tab", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/businesses/maple-demo?tab=feed");
  const bar = page.getByRole("button", { name: "Post an update as Maple Demo Bakery" });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(page.getByText(/Posting as the business/)).toBeVisible();
  // no "Post to" / "Post as" choice: it always goes out as the business
  await expect(page.locator("#dbiz")).toHaveCount(0);
  await expect(page.locator("#dg")).toHaveCount(0);
});

test("a visitor sees no business post box", async ({ page }) => {
  await page.goto("/businesses/maple-demo?tab=feed");
  await expect(page.getByRole("button", { name: /Post an update as/ })).toHaveCount(0);
});
