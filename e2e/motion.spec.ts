import { expect, test } from "@playwright/test";

// Motion plan, phase 3: windows fade out instead of vanishing, and the main tabs' highlight slides. Nothing on
// screen changes at rest, the copy can't be clicked, and people who ask for less motion get none of it.
test.describe("windows leave smoothly", () => {
  test("a closed window fades out for a moment, then is gone; the copy can't be clicked", async ({ page }) => {
    await page.goto("/smb-advisor", { waitUntil: "networkidle" });
    const r = await page.evaluate(async () => {
      const o = document.createElement("div");
      o.className = "overlay";
      o.innerHTML = '<div class="modal" role="dialog">Hi</div>';
      document.querySelector(".zip")!.appendChild(o);
      await new Promise((x) => setTimeout(x, 50));
      o.remove();
      await new Promise((x) => setTimeout(x, 30));
      const ghost = document.querySelector<HTMLElement>(".zghost .overlay");
      const during = { there: !!ghost, anim: ghost ? getComputedStyle(ghost).animationName : "", clicks: getComputedStyle(document.querySelector(".zghost")!).pointerEvents };
      await new Promise((x) => setTimeout(x, 400));
      return { ...during, after: !!document.querySelector(".zghost .overlay") };
    });
    expect(r).toEqual({ there: true, anim: "zfadeout", clicks: "none", after: false });
  });

  test("less motion: a closed window just goes", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/smb-advisor", { waitUntil: "networkidle" });
    const there = await page.evaluate(async () => {
      const o = document.createElement("div");
      o.className = "overlay";
      document.querySelector(".zip")!.appendChild(o);
      await new Promise((x) => setTimeout(x, 30));
      o.remove();
      await new Promise((x) => setTimeout(x, 20));
      return !!document.querySelector(".zghost .overlay");
    });
    expect(there).toBe(false);
  });

  test("the main tabs' highlight sits on the chosen tab", async ({ page }) => {
    await page.goto("/businesses", { waitUntil: "networkidle" });
    const nav = page.locator(".pillnav");
    await expect(nav).toHaveAttribute("data-glide", "");
    const [ind, tab] = await page.evaluate(() => {
      const i = document.querySelector<HTMLElement>(".pillind")!;
      const a = document.querySelector<HTMLElement>('.pillnav a[aria-current="page"]')!;
      return [[i.offsetLeft, i.offsetWidth], [a.offsetLeft, a.offsetWidth]];
    });
    expect(ind).toEqual(tab);
  });
});

