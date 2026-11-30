import { describe, expect, it } from "vitest";
import { buildInsights, launchPlan, MANAGER_DEFAULTS, roleOf, visibility, type MgrFacts } from "@/lib/maple-manager";

const base: MgrFacts = { first: "Ana", role: "owner", ageDays: 2, photo: true, headline: true, city: true, bio: true, helps: 1, conns: 10, requests: 0, biz: { name: "Ana's Bakery", pct: 100, next: null }, deadline: null };

describe("Maple hub manager rules", () => {
  it("raises nothing when everything is done and the role tip is off", () => {
    expect(buildInsights(base, { ...MANAGER_DEFAULTS, kinds: { ...MANAGER_DEFAULTS.kinds, role: false } })).toEqual([]);
  });
  it("puts a deadline due in 2 days first, and keeps at most 3", () => {
    const f = { ...base, photo: false, conns: 1, requests: 2, deadline: { title: "GST/HST return", days: 2 } };
    const out = buildInsights(f, MANAGER_DEFAULTS);
    expect(out).toHaveLength(3);
    expect(out[0].kind).toBe("deadline");
    expect(out[0].title).toBe("GST/HST return is due in 2 days");
    expect(out.every((i) => i.why.length > 0 && i.act[1].startsWith("/"))).toBe(true);
  });
  it("leaves out deadlines further away than the team's setting, and kinds the team turned off", () => {
    const f = { ...base, deadline: { title: "T2 return", days: 20 }, requests: 1 };
    const out = buildInsights(f, { ...MANAGER_DEFAULTS, kinds: { ...MANAGER_DEFAULTS.kinds, requests: false } });
    expect(out.map((i) => i.kind)).not.toContain("deadline");
    expect(out.map((i) => i.kind)).not.toContain("requests");
  });
  it("never shows a role tip that links off the Hub", () => {
    const c = { ...MANAGER_DEFAULTS, tips: { ...MANAGER_DEFAULTS.tips, owner: ["Go", "Go", "//evil.example"] as [string, string, string] } };
    expect(buildInsights(base, c).find((i) => i.kind === "role")).toBeUndefined();
  });
  it("scores the launch plan by the steps done", () => {
    const f = { ...base, photo: false, conns: 0, biz: null };
    const steps = launchPlan(f);
    expect(steps.map((s) => s.key)).toEqual(["photo", "headline", "bio", "biz", "connect"]);
    expect(visibility(steps)).toBe(40);
    expect(launchPlan(f, "advisor").map((s) => s.key)).toContain("helps");
  });
  it("treats anyone with a business page as an owner", () => {
    expect(roleOf("provider", true)).toBe("owner");
    expect(roleOf("advisor", true)).toBe("advisor");
    expect(roleOf(null, false)).toBe("pro");
  });
});
