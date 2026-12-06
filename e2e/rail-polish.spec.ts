import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// 30 Nov 2026 (SK): no scrollbar on the left column, the member card shows the header the member saved,
// and "See more" on long posts is small and blue.
test("the left column scrolls without a visible scrollbar", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto("/feed", { waitUntil: "networkidle" });
  const rail = page.locator(".cols > .rail.lrail");
  const s = await rail.evaluate((el: HTMLElement) => ({ sw: getComputedStyle(el).scrollbarWidth, bar: el.offsetWidth - el.clientWidth, y: getComputedStyle(el).overflowY, tall: el.scrollHeight > el.clientHeight }));
  expect(s.sw).toBe("none");
  expect(s.bar).toBe(0);
  expect(s.y).toBe("auto"); // it still scrolls
  if (s.tall) {
    await rail.evaluate((el) => el.scrollBy(0, 200));
    expect(await rail.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  }
});

test("the member card shows the header the member saved, and the dark band when there is none", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, false, undefined, { header: 2 })]); // Navy
  await page.goto("/feed", { waitUntil: "networkidle" });
  const ban = page.locator(".pcard .pban");
  await expect(ban).toHaveClass(/own/);
  expect(await ban.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("data:image/svg+xml");
  expect(decodeURIComponent(await ban.evaluate((el) => getComputedStyle(el).backgroundImage))).toContain("#1E3A8A");
  await context.clearCookies();
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  await expect(page.locator(".pcard .pban")).not.toHaveClass(/own/);
});

test("See more on a long post is small and in the link blue", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  // the test feed has no long post: add one post body with the same classes PostBody uses, inside the feed
  await page.locator("article.post").first().evaluate((post) => {
    post.insertAdjacentHTML("beforeend", '<div id="t-long"><p class="text-[0.9062rem] text-zinc-900 leading-[1.6]">Long text</p><button type="button" class="seemore">See more</button></div>');
  });
  const st = await page.locator("#t-long button").evaluate((el) => ({ size: getComputedStyle(el).fontSize, color: getComputedStyle(el).color, weight: getComputedStyle(el).fontWeight, body: getComputedStyle(el.previousElementSibling!).fontSize }));
  expect(parseFloat(st.size)).toBe(13);
  expect(parseFloat(st.size)).toBeLessThan(parseFloat(st.body));
  expect(st.color).toBe("rgb(0, 104, 168)"); // the link blue (--link): SMB Circle Ocean Blue text shade #0068A8
  expect(st.weight).toBe("600");
});
