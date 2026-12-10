import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Update 74: the footer on a dark navy background with a red Canadian line on top. Every link it had is still there.
test("the footer is dark navy, keeps every link, and visitors get Join free", async ({ page }) => {
  await page.goto("/about", { waitUntil: "networkidle" });
  const f = page.locator("footer.sitefooter");
  await expect(f).toBeVisible();
  // a dark background (the gradient's first colour is deep navy)
  expect(await f.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("rgb(13, 31, 63)");
  for (const h of ["SMB Circle", "Help and policies", "CanadianSME Events", "Contact"]) await expect(f.getByRole("heading", { name: h })).toBeVisible();
  for (const [name, href] of [["Home", "/feed"], ["About us", "/about"], ["How SMB Circle works", "/how-smb-circle-works"], ["Members", "/members"], ["Groups", "/groups"], ["Membership plans", "/membership-plans"], ["Help", "/help"], ["Contact us", "/contact"], ["All policies", "/policies"], ["Community guidelines", "/policies/community-guidelines"], ["Terms and conditions", "/policies/terms"], ["Privacy policy", "/policies/privacy-policy"], ["Accessibility", "/policies/accessibility"]]) {
    await expect(f.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }
  await expect(f.getByRole("button", { name: "Cookie settings" })).toBeVisible();
  await expect(f.getByRole("link", { name: /Small Business Show/ })).toHaveAttribute("target", "_blank");
  await expect(f.getByRole("link", { name: "notifications@smbcircle.com" })).toHaveAttribute("href", "mailto:notifications@smbcircle.com");
  await expect(f.getByRole("link", { name: "+1 437 778 4446" })).toHaveAttribute("href", "tel:+14377784446");
  await expect(f.getByRole("link", { name: "Join free" })).toHaveAttribute("href", "/auth/sign-up");
  await expect(f).toContainText(`© ${new Date().getFullYear()} Cmarketing Inc. All rights reserved.`);
  await expect(page.locator(".copy")).toHaveCount(0);
});

test("members don't see Join free in the footer", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/about", { waitUntil: "networkidle" });
  await expect(page.locator("footer.sitefooter")).toBeVisible();
  await expect(page.locator("footer.sitefooter").getByRole("link", { name: "Join free" })).toHaveCount(0);
});

for (const width of [390, 768, 1280]) {
  test(`the footer fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/about", { waitUntil: "networkidle" });
    const f = page.locator("footer.sitefooter");
    const box = await f.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(width);
    expect(await f.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

for (const dark of [false, true]) {
  test(`the footer has no serious accessibility problems (${dark ? "dark" : "light"})`, async ({ page }) => {
    await page.addInitScript((d) => { try { localStorage.setItem("smbhub.theme", d ? "dark" : "light"); } catch {} }, dark);
    await page.goto("/about", { waitUntil: "networkidle" });
    const r = await new AxeBuilder({ page }).include("footer.sitefooter").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`)).toEqual([]);
  });
}
