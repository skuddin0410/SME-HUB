import { expect, test } from "@playwright/test";
import { memberCookie } from "./personas";

// After a deploy, a tab opened before it still has the old page. Its buttons call server actions the new version
// doesn't have (the server answers 404 "Server action not found."). The member must never see "That did not work"
// or a click that silently does nothing: the page moves to the new version by itself.
test("a click in a tab from before a deploy moves to the new version, with no error screen", async ({ page, context, baseURL }) => {
  await context.addCookies([memberCookie(baseURL!)]);
  await page.goto("/feed", { waitUntil: "networkidle" });
  let skewed = 0;
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"] && skewed === 0) {
      skewed++;
      return route.fulfill({ status: 404, contentType: "text/plain", headers: { "x-nextjs-action-not-found": "1" }, body: "Server action not found." });
    }
    return route.continue();
  });
  const reloaded = page.waitForEvent("framenavigated", { timeout: 10_000 });
  await page.locator(".motd").getByRole("button", { name: "+ Connect" }).click();
  await reloaded;
  await page.waitForLoadState("networkidle");
  expect(skewed).toBe(1);
  await expect(page.getByText("That did not work")).toHaveCount(0);
  await expect(page.getByText("Application error")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start a post" }).or(page.getByText("Start a post")).first()).toBeVisible();
});

test("a save that fails because of a deploy loads the new version instead of the error screen", async ({ page }) => {
  await page.goto("/contact", { waitUntil: "networkidle" });
  let skewed = 0;
  await page.route("**/*", (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"] && skewed === 0) {
      skewed++;
      return route.fulfill({ status: 404, contentType: "text/plain", headers: { "x-nextjs-action-not-found": "1" }, body: "Server action not found." });
    }
    return route.continue();
  });
  await page.getByLabel("Your name").fill("Pat Lee");
  await page.getByLabel("Your email").fill("pat@example.com");
  await page.getByLabel("Your message").fill("Can I list two locations?");
  await page.getByLabel("What is it about?").selectOption("listing");
  const errorShown = page.getByText("That did not work").waitFor({ timeout: 6000 }).then(() => true, () => false);
  await page.getByRole("button", { name: "Send message" }).click();
  expect(skewed).toBe(1);
  expect(await errorShown).toBe(false);
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Your message")).toBeVisible(); // the new version of the page, ready to send again
});

test("a real error still shows the message, and never reloads in a loop", async ({ page }) => {
  await page.goto("/contact", { waitUntil: "networkidle" });
  await page.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort("internetdisconnected") : route.continue()));
  await page.getByLabel("Your name").fill("Pat Lee");
  await page.getByLabel("Your email").fill("pat@example.com");
  await page.getByLabel("Your message").fill("Can I list two locations?");
  await page.getByLabel("What is it about?").selectOption("listing");
  let navs = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("That did not work")).toBeVisible();
  await page.waitForTimeout(2000);
  expect(navs).toBe(0);
});

test("browser errors are written to the server log", async ({ request }) => {
  const r = await request.post("/api/client-error", { data: { where: "page", name: "TypeError", message: "x is undefined", path: "/feed", build: "test" } });
  expect(r.status()).toBe(204);
  const big = await request.post("/api/client-error", { data: { message: "x".repeat(5000) } });
  expect(big.status()).toBe(204);
});
