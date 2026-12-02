import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Update 79: business pages in the Groups layout, About under the name, and the team on the page

const serious = async (page: import("@playwright/test").Page, include: string) => {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`);
};

test("a business page looks like a group page: header card, About under the name, round tabs and a side column", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/businesses/maple-demo", { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "← Business Directory" })).toHaveAttribute("href", "/businesses");
  const head = page.locator(".ghero.bzg");
  await expect(head.getByRole("heading", { level: 1, name: "Maple Demo Bakery" })).toBeVisible();
  await expect(head.locator(".bzgabout")).toContainText("Small-batch bread and pastry.");
  await expect(head.getByRole("link", { name: "More about us" })).toHaveAttribute("href", "/businesses/maple-demo?tab=about");
  const tabs = page.getByRole("navigation", { name: "Business page sections" });
  await expect(tabs.getByRole("link", { name: "Updates" })).toHaveAttribute("aria-current", "page");
  // Update 80: three columns like a group: owner, contact and hours on the left; team and similar businesses on the right
  const left = page.getByRole("complementary", { name: "About Maple Demo Bakery" });
  await expect(left.getByRole("heading", { name: "Owner" })).toBeVisible();
  await expect(left.getByRole("heading", { name: "Contact" })).toBeVisible();
  await expect(left.getByRole("heading", { name: "Hours" })).toBeVisible();
  const right = page.getByRole("complementary", { name: "People and businesses related to Maple Demo Bakery" });
  await expect(right.getByRole("heading", { name: "Team" })).toBeVisible();
  await expect(right.getByText("Marketing Manager")).toBeVisible();
  await expect(right.getByRole("link", { name: "Luc Bouchard" })).toHaveAttribute("href", "/members/00000000-0000-4000-8000-000000000012");
  // the logo comes first, the name beside it
  const id = page.locator(".bzgid");
  await expect(id.locator(".bzglogo")).toBeVisible();
  const [logo, name] = await Promise.all([id.locator(".bzglogo").boundingBox(), id.getByRole("heading", { level: 1 }).boundingBox()]);
  expect(logo!.x + logo!.width).toBeLessThanOrEqual(name!.x);
  expect(logo!.width).toBeGreaterThanOrEqual(64);
  expect(await serious(page, ".zip .wrap")).toEqual([]);
});

test("visitors see the same page, with the team", async ({ page }) => {
  await page.goto("/businesses/maple-demo", { waitUntil: "networkidle" });
  await expect(page.locator(".bzgabout")).toContainText("Small-batch bread");
  await expect(page.getByRole("complementary", { name: "About Maple Demo Bakery" }).getByText("Owner and head baker")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "People and businesses related to Maple Demo Bakery" }).getByText("Owner and head baker")).toBeVisible();
});

test("the owner finds any member by name and adds them to the team with a job title", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/businesses/mine/maple-demo?tab=team", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Add a team member" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to team" })).toBeDisabled();
  await page.getByLabel("Name").fill("Ama");
  await page.getByRole("button", { name: /Amara Okafor/ }).click();
  await page.getByLabel(/Job title/).last().fill("Sales Lead");
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.locator(".toast")).toHaveText("Added to the team");
  expect(await serious(page, ".bztm")).toEqual([]);
});
