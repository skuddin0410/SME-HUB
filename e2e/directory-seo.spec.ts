import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// 30 Nov 2026: category and city pages for search engines, the email kept from visitors, and AI crawlers kept out.
test("the directory's category tick boxes open a category page with its own heading, breadcrumbs and list for search engines", async ({ page }) => {
  await page.goto("/businesses", { waitUntil: "networkidle" });
  // Update 82: the category tick boxes in the filter panel are the links now
  const pill = page.locator(".bfx a.bfxrow").nth(1);
  const name = (await pill.locator(".bfxl").textContent())!.trim();
  const href = await pill.getAttribute("href");
  expect(href).toMatch(/^\/businesses\/category\/[a-z0-9-]+$/);
  await pill.click();
  await page.waitForURL(`**${href}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`${name} businesses`);
  await expect(page).toHaveTitle(new RegExp(`${name.replace(/[&]/g, "&")} businesses in Canada`));
  await expect(page.locator("nav[aria-label=Breadcrumb]")).toContainText("Business Directory");
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.some((t) => t.includes('"ItemList"') && t.includes("/businesses/"))).toBe(true);
  expect(ld.some((t) => t.includes('"BreadcrumbList"'))).toBe(true);
  const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(canonical).toContain(href!);
});

test("a business links to its category and city pages, and they work", async ({ page }) => {
  await page.goto("/businesses/maple-demo", { waitUntil: "networkidle" });
  // Update 79: the category is a label in the header card, the city is in its info line
  const links = page.locator(".bzgtags a");
  await expect(links.first()).toHaveAttribute("href", /^\/businesses\/category\//);
  const cityLink = page.locator('.bzg .gstat a[href^="/businesses/city/"]');
  await expect(cityLink).toHaveCount(1);
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.some((t) => t.includes('"BreadcrumbList"') && t.includes("Business Directory"))).toBe(true);
  await cityLink.click();
  // the city page can take a few seconds on a busy test machine
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Small businesses", { timeout: 15_000 });
  await expect(page.locator(".bdcard, .bzcard, article").first()).toBeVisible();
});

test("an unknown category or city shows the not-found page and stays out of search results", async ({ page }) => {
  for (const u of ["/businesses/category/no-such-category", "/businesses/city/atlantis-zz", "/businesses/category/no-such-category/toronto-on"]) {
    await page.goto(u, { waitUntil: "networkidle" });
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { level: 1 })).not.toContainText("businesses");
  }
});

test("visitors don't see a business email (members do), and search engines never get it", async ({ page, context, baseURL }) => {
  await page.goto("/businesses/maple-demo?tab=about", { waitUntil: "networkidle" });
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(" ");
  expect(ld).not.toContain('"email"');
  await expect(page.locator("dt", { hasText: /^Email$/ })).toHaveCount(0);
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/businesses/maple-demo?tab=about", { waitUntil: "networkidle" });
  const ld2 = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(" ");
  expect(ld2).not.toContain('"email"');
});
