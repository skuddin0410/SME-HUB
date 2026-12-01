import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// Update 77: product feedback round 3

const serious = async (page: import("@playwright/test").Page, include: string) => {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.target?.join(" ")}`);
};

test("the left menu is grouped: Quick access, Community, Business growth, Saved, with AI Matches", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  const nav = page.getByRole("navigation", { name: "Your shortcuts" });
  await expect(nav.getByRole("heading")).toHaveText(["Quick access", "Community", "Business growth", "Saved"]);
  await expect(nav.getByRole("link", { name: "AI Matches" })).toHaveAttribute("href", "/matches");
  await expect(nav.getByRole("link", { name: /AI matchmaking/ })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Grants" })).toHaveAttribute("href", "/grants");
  await expect(nav.getByRole("link", { name: "Deadlines" })).toHaveAttribute("href", "/deadlines");
  await expect(nav.getByRole("link", { name: /Bookmarks/ })).toHaveAttribute("href", "/feed?saved=1");
  expect(await serious(page, ".lnav")).toEqual([]);
});

test("who reacted: the reaction summary opens the list with tabs, View profile and Connect", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, false, undefined, { rx: 1 })]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  const btn = page.getByRole("button", { name: "See who reacted (3)" }).first();
  await btn.hover();
  await expect(page.getByRole("tooltip")).toContainText("Luc Bouchard");
  await btn.click();
  const dlg = page.getByRole("dialog", { name: "Reactions" });
  await expect(dlg.getByRole("tab", { name: "All 3" })).toHaveAttribute("aria-selected", "true");
  await expect(dlg.getByText("Luc Bouchard")).toBeVisible();
  await expect(dlg.getByText("Sam Member (you)")).toBeVisible();
  await expect(dlg.getByRole("link", { name: "View profile" }).first()).toHaveAttribute("href", "/members/00000000-0000-4000-8000-000000000012");
  await expect(dlg.getByRole("button", { name: "Connect" }).first()).toBeVisible();
  await dlg.getByRole("tab", { name: /Insightful 1/ }).click();
  await expect(dlg.getByText("Amara Okafor")).toBeVisible();
  await expect(dlg.getByText("Luc Bouchard")).toHaveCount(0);
  expect(await serious(page, ".wrmodal")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
});

test("New story: drag and drop files here, or browse; the box lights up when a file is dragged over", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Add to your story" }).first().click();
  const dlg = page.getByRole("dialog", { name: "New story" });
  await expect(dlg.getByText("Drag and drop files here, or browse")).toBeVisible();
  const drop = dlg.locator(".stdrop");
  const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["GIF89a"], "notes.gif", { type: "image/gif" })); return d; });
  await drop.dispatchEvent("dragenter", { dataTransfer: dt });
  await expect(drop).toHaveClass(/over/);
  await expect(dlg.getByText("Drop to add to your story")).toBeVisible();
  await drop.dispatchEvent("drop", { dataTransfer: dt });
  await expect(drop).not.toHaveClass(/over/);
  await expect(dlg.getByText("This file type is not allowed. Use JPG, PNG, WebP, MP4, MOV, WebM.")).toBeVisible();
});

test("Maple's setup checklist on Maple's page asks who to meet in a short window, then confirms", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/maple", { waitUntil: "networkidle" });
  const card = page.locator(".mlsetup");
  await expect(card.getByRole("heading", { name: "Your Maple setup" })).toBeVisible();
  await card.getByRole("button", { name: /Say who you want to meet/ }).click();
  const dlg = page.getByRole("dialog", { name: "Who do you want to meet?" });
  await dlg.getByLabel(/^Who/).fill("Marketing directors");
  await dlg.getByLabel(/Industry/).fill("banking");
  await dlg.getByLabel(/Location/).fill("Toronto");
  await dlg.getByLabel("Why").selectOption("customers");
  await expect(dlg.getByText("Marketing directors · in banking · near Toronto · to find customers")).toBeVisible();
  expect(await serious(page, ".mtmodal")).toEqual([]);
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Done. Maple will now use this to improve your matches." })).toBeVisible();
  await expect(page).toHaveURL(/\/maple$/);
});

// Update 78: posting corrections

test("who reposted: '2 reposts' opens the Reposts tab", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!, false, undefined, { rx: 1 })]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "See who reposted (2)" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Reposts" });
  await expect(dlg.getByRole("tab", { name: /Reposts 2/ })).toHaveAttribute("aria-selected", "true");
  await expect(dlg.getByText("Nadia Rahman")).toBeVisible();
  await dlg.getByRole("tab", { name: "All 3" }).click();
  await expect(page.getByRole("dialog", { name: "Reactions" }).getByText("Amara Okafor")).toBeVisible();
  expect(await serious(page, ".wrmodal")).toEqual([]);
});

test("comments and replies have an emoji button that adds the emoji where you're typing", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Comments, / }).first().click();
  const box = page.getByRole("textbox", { name: "Add a comment" }).first();
  await box.fill("Thanks");
  await page.getByRole("button", { name: "Add an emoji" }).first().click();
  await page.getByRole("button", { name: "Add 🙏" }).click();
  await expect(box).toHaveValue("Thanks🙏");
  await expect(page.getByRole("button", { name: "Add 🙏" })).toHaveCount(0);
});

test("the post window takes photos dragged onto it", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Start a post" }).first().click();
  const dlg = page.locator(".modal.cpm");
  const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["x"], "notes.txt", { type: "text/plain" })); return d; });
  await dlg.dispatchEvent("dragenter", { dataTransfer: dt });
  await expect(page.getByText("Drop to add to your post")).toBeVisible();
  await dlg.dispatchEvent("drop", { dataTransfer: dt });
  await expect(page.getByText("Drop to add to your post")).toHaveCount(0);
  await expect(dlg.getByText("You can add photos, a video or a PDF to a post.")).toBeVisible();
});

test("Edit profile: a new profile photo opens the cropper first", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/profile/edit", { waitUntil: "networkidle" });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAAG0lEQVR4XmM8IafBQApgIkUxCIxqIAYMh1ACAIimASaokdRXAAAAAElFTkSuQmCC", "base64");
  await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  const dlg = page.getByRole("dialog", { name: "Crop your photo" });
  await expect(dlg.getByLabel("Zoom")).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Use this photo" })).toBeEnabled();
  expect(await serious(page, ".avcrop")).toEqual([]);
  await dlg.getByRole("button", { name: "Cancel" }).click();
  await expect(dlg).toHaveCount(0);
});
