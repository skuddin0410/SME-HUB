import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Update 71: a new post from another member appears in the open feed by itself. There is no "N new posts"
// button any more, and a member who has scrolled down keeps reading the same post without the page jumping.
// (The mock has no Realtime, so this waits for the feed's 30-second check: the slow path.)
const MOCK = "http://127.0.0.1:54398";

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, false, undefined, { live: 1 })]);
});

test("a new post appears by itself and the post being read stays still", async ({ page, request }) => {
  test.setTimeout(120_000);
  await request.get(`${MOCK}/__feed_live?off=1`);
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto("/feed", { waitUntil: "domcontentloaded" });
  const reading = page.locator("article.post", { has: page.getByRole("heading", { name: "Wholesale boxes" }) });
  await expect(reading).toBeVisible();

  // the member scrolls so the post they are reading sits near the top of the screen
  await reading.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120));
  await page.waitForTimeout(300);
  const before = await reading.evaluate((el) => ({ top: el.getBoundingClientRect().top, y: window.scrollY }));
  expect(before.y).toBeGreaterThan(160);

  // another member posts
  await request.get(`${MOCK}/__feed_live`);

  await expect(page.locator("article.post", { has: page.getByRole("heading", { name: "Fresh from Luc" }) })).toHaveCount(1, { timeout: 75_000 });
  await page.waitForTimeout(600);
  const after = await reading.evaluate((el) => ({ top: el.getBoundingClientRect().top, y: window.scrollY }));
  // the page moved down by exactly the new post's height, so the post being read did not move on screen
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(2);
  expect(after.y).toBeGreaterThan(before.y);
  // and no button to press
  await expect(page.getByRole("button", { name: /new posts?$/ })).toHaveCount(0);

  // the new post is the first one in the feed
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator("article.post").first().getByRole("heading", { name: "Fresh from Luc" })).toBeVisible();
});
