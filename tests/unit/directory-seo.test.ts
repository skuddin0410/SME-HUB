import { describe, expect, it } from "vitest";
import { catHref, cityHref, findCategory, findCity, landing, landingDescription, slug } from "@/lib/directory-seo";
import { vi } from "vitest";
import { BLOCKED_BOTS } from "@/lib/seo";

describe("category and city pages", () => {
  it("makes clean addresses", () => {
    expect(slug("Food & Drink")).toBe("food-and-drink");
    expect(slug("Santé et bien-être")).toBe("sante-et-bien-etre");
    expect(catHref("Food & Drink")).toBe("/businesses/category/food-and-drink");
    expect(cityHref("Trois-Rivières", "QC")).toBe("/businesses/city/trois-rivieres-qc");
    expect(catHref("Legal", { city: "St. John's", province: "NL" })).toBe("/businesses/category/legal/st-john-s-nl");
  });
  it("only finds real categories and cities", () => {
    expect(findCategory("food-and-drink", ["Food & Drink", "Legal"])).toBe("Food & Drink");
    expect(findCategory("nope", ["Food & Drink"])).toBeNull();
    const cities = [{ city: "London", province: "ON" }, { city: "London", province: "BC" }];
    expect(findCity("london-on", cities)).toEqual({ city: "London", province: "ON" });
    expect(findCity("london-ab", cities)).toBeNull();
  });
  it("writes the heading, breadcrumbs and description", () => {
    const l = landing("Food & Drink", { city: "Toronto", province: "ON" });
    expect(l.title).toBe("Food & Drink businesses in Toronto, ON");
    expect(l.path).toBe("/businesses/category/food-and-drink/toronto-on");
    expect(l.crumbs.map((c) => c[0])).toEqual(["Business Directory", "Food & Drink", "Toronto"]);
    expect(landingDescription(l, 12)).toMatch(/^12 food & drink businesses in Toronto, ON on SMB Circle/);
    expect(landing(null, { city: "Calgary", province: "AB" }).title).toBe("Small businesses in Calgary, AB");
    expect(landing("Legal", null).title).toBe("Legal businesses in Canada");
  });
});

describe("robots.txt", () => {
  it("keeps AI training crawlers and agents out, and search engines in", () => {
    expect(BLOCKED_BOTS).toEqual(expect.arrayContaining(["GPTBot", "CCBot", "ClaudeBot", "Google-Extended", "Bytespider", "ChatGPT-User"]));
    expect(BLOCKED_BOTS).not.toEqual(expect.arrayContaining(["Googlebot", "Bingbot", "OAI-SearchBot"]));
  });
  it("on smbcircle.com: AI crawlers blocked, everyone else allowed except private pages, with the sitemap", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://smbcircle.com");
    const r = (await import("@/app/robots")).default();
    const rules = r.rules as { userAgent: string | string[]; allow?: string; disallow?: string | string[] }[];
    expect(rules[0].userAgent).toContain("GPTBot");
    expect(rules[0].disallow).toBe("/");
    expect(rules[1]).toMatchObject({ userAgent: "*", allow: "/" });
    expect(rules[1].disallow).toEqual(expect.arrayContaining(["/admin", "/cms", "/messages"]));
    expect(r.sitemap).toBe("https://smbcircle.com/sitemap.xml");
    vi.unstubAllEnvs();
  });
  it("on test.smbcircle.com: crawlable only so pages marked noindex drop out of Google, and no sitemap", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://test.smbcircle.com");
    const seo = await import("@/lib/seo");
    expect(seo.IS_TEST_SITE).toBe(true);
    expect(seo.INDEXABLE).toBe(false);
    const r = (await import("@/app/robots")).default();
    expect(r.sitemap).toBeUndefined();
    vi.unstubAllEnvs();
  });
});
