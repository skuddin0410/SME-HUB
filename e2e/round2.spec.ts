import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Update 75: product feedback round 2

const serious = async (page: import("@playwright/test").Page, include: string) => {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`);
};

test.describe("weekly threads", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([memberCookie(baseURL!)]);
  });

  test("Monday: follow, share to feed, back to feed, earlier weeks, and anyone can reply under a reply", async ({ page }) => {
    await page.goto("/thread/mon", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "What are you working on this week?" })).toBeVisible();
    await expect(page.getByRole("link", { name: "← Back to feed" })).toHaveAttribute("href", "/feed");
    const follow = page.getByRole("button", { name: "Follow discussion" });
    await follow.click();
    await expect(page.getByRole("button", { name: "Following" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: "Share to feed" })).toHaveAttribute("href", /\/feed\?share=%2Fthread%2Fmon&title=/);
    await expect(page.getByRole("link", { name: "Earlier weeks" })).toHaveAttribute("href", "/thread/archive");
    await page.getByRole("button", { name: "Reply", exact: true }).first().click();
    await expect(page.getByPlaceholder("Your reply", { exact: true })).toBeVisible();
    expect(await serious(page, ".ccpage")).toEqual([]);
  });

  test("Ask an Advisor: the Advisor's field and province, the asker's follow-up and Mark as solved", async ({ page }) => {
    await page.goto("/thread/wed", { waitUntil: "networkidle" });
    await expect(page.locator(".ccadv")).toContainText("Luc Bouchard (Tax and accounting, Quebec)");
    const ans = page.locator(".ccans").first();
    await expect(ans).toContainText("Tax and accounting · Quebec");
    await expect(ans.getByRole("link", { name: "Book a consultation" })).toBeVisible();
    await ans.getByRole("button", { name: "Mark as solved" }).click();
    await expect(ans.getByRole("button", { name: "Solved" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Ask a follow-up" })).toBeVisible();
  });

  test("Friday: a promotion form with its own fields, promotion cards with Active or Ended, Interested and Near me", async ({ page }) => {
    await page.goto("/thread/fri", { waitUntil: "networkidle" });
    const form = page.getByRole("form", { name: "Your promotion for this week" });
    for (const l of ["Business name and a one-line pitch", "What you do", "Who you help", "This week’s offer", "Location", "Link (business page or booking)", "Button text", "Offer ends"]) await expect(form.getByLabel(l)).toBeVisible();
    const cards = page.locator(".ccpromo");
    await expect(cards).toHaveCount(2);
    await expect(cards.first().locator(".ccstatus")).toContainText("Active until");
    await expect(cards.first().getByRole("link", { name: /Book a tasting/ })).toHaveAttribute("href", "https://example.com/maple");
    await expect(cards.nth(1).locator(".ccstatus")).toHaveText("Ended");
    await expect(page.getByRole("button", { name: /Interested · 4/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Near me" })).toBeVisible();
    expect(await serious(page, ".ccpage")).toEqual([]);
  });

  test("the archive lists earlier weeks and searches their replies", async ({ page }) => {
    await page.goto("/thread/archive", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Earlier weekly threads" })).toBeVisible();
    await expect(page.locator(".ccarlist li")).toHaveCount(3);
    await page.getByLabel("Search earlier threads").fill("HST");
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("heading", { name: "Replies that mention “HST”" })).toBeVisible();
    await expect(page.locator(".ccreplies .ccr").first()).toContainText("GST/HST");
  });

  test("Share to feed opens the post window with the thread's link", async ({ page }) => {
    await page.goto("/feed?share=%2Fthread%2Fmon&title=What%20are%20you%20working%20on%3F", { waitUntil: "networkidle" });
    await expect(page.getByRole("dialog").locator("textarea").first()).toHaveValue(/What are you working on\?: join the discussion on SMB Circle http.*\/thread\/mon/);
  });
});

test.describe("business page: hours and contact details", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([memberCookie(baseURL!)]);
  });

  test("hours: open or closed per day, copy Monday, open 24 hours, split hours, closed dates and an Open now preview", async ({ page }) => {
    await page.goto("/businesses/mine/maple-demo", { waitUntil: "networkidle" });
    const hours = page.locator(".bzhours");
    await expect(hours.getByRole("switch", { name: "Monday open" })).toBeVisible();
    const sun = hours.getByRole("switch", { name: "Sunday open" });
    if (await sun.isChecked()) await sun.click();
    await expect(hours.getByLabel("Sunday opens")).toHaveCount(0);
    await hours.getByRole("button", { name: "Copy Monday to every day" }).click();
    await expect(hours.getByLabel("Sunday opens")).toBeVisible();
    const sat = hours.locator("li").filter({ hasText: "Saturday" });
    await sat.getByLabel("Open 24 hours").check();
    await expect(hours.getByLabel("Saturday opens")).toHaveCount(0);
    await hours.locator("li").filter({ hasText: "Tuesday" }).getByRole("button", { name: "+ Add another time period" }).click();
    await expect(hours.getByLabel("Tuesday opens (period 2)")).toBeVisible();
    await hours.getByLabel("Add a date").fill("2031-12-25");
    await hours.getByRole("button", { name: "Add date" }).click();
    await expect(hours.locator(".bzchips li")).toContainText("Dec 25, 2031");
    await expect(hours.locator(".bzpreview")).toContainText(/Your page shows right now: (Open now|Closed)/);
    const json = JSON.parse(await hours.locator('input[name="hours_json"]').inputValue());
    expect(json.sat).toEqual([["00:00", "00:00"]]);
    expect(json.tue).toHaveLength(2);
    expect(await hours.locator('input[name="closures"]').inputValue()).toContain("2031-12-25");
  });

  test("contact details: who sees each one sits beside it, private by default, with a preview", async ({ page }) => {
    await page.goto("/businesses/mine/maple-demo", { waitUntil: "networkidle" });
    const box = page.locator(".bzcontact");
    for (const w of ["your address", "your email", "your phone", "your WhatsApp"]) await expect(box.getByLabel(`Who sees ${w}`)).toBeVisible();
    await box.getByLabel("Email", { exact: true }).fill("hello@maple.ca");
    await box.getByLabel("Who sees your email").selectOption("public");
    await box.getByLabel("Phone", { exact: true }).fill("416 555 0100");
    await box.getByLabel("Who sees your phone").selectOption("connections");
    await expect(box.locator(".bzcpreview")).toContainText("Everyone sees: hello@maple.ca");
    await expect(box.locator(".bzcpreview")).toContainText("Your connections also see: 416 555 0100");
    // each choice is level with its field
    const f = await box.getByLabel("Email", { exact: true }).boundingBox();
    const v = await box.getByLabel("Who sees your email").boundingBox();
    expect(Math.abs(f!.y + f!.height - (v!.y + v!.height))).toBeLessThan(6);
    expect(await serious(page, ".bzcontact")).toEqual([]);
    expect(await serious(page, ".bzhours")).toEqual([]);
  });
});
