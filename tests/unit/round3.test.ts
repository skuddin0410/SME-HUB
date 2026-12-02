import { describe, expect, it } from "vitest";
import { meetText, readMeet } from "@/lib/meet-text";
import { buildInsights, isMeetLink, mapleSetup, MANAGER_DEFAULTS, type MgrFacts } from "@/lib/maple-manager";

const base: MgrFacts = { first: "Sara", role: "owner", ageDays: 2, photo: true, headline: true, city: true, bio: true, helps: 1, conns: 9, requests: 0, biz: null, deadline: null, meet: "" };

describe("Round 3: Maple's who-to-meet window", () => {
  it("writes the four answers as one line and reads them back", () => {
    const t = meetText({ who: "Marketing directors", industry: "banking", where: "Toronto", purpose: "customers" });
    expect(t).toBe("Marketing directors · in banking · near Toronto · to find customers");
    expect(readMeet(t)).toEqual({ who: "Marketing directors", industry: "banking", where: "Toronto", purpose: "customers" });
  });
  it("keeps older free text as the Who answer", () => {
    expect(readMeet("Café owners in Mississauga")).toEqual({ who: "Café owners in Mississauga", industry: "", where: "", purpose: "" });
  });
  it("leaves out empty answers and stays within 200 characters", () => {
    expect(meetText({ who: "Bookkeepers", industry: "", where: "", purpose: "" })).toBe("Bookkeepers");
    expect(meetText({ who: "x".repeat(300), industry: "y".repeat(300), where: "z".repeat(300), purpose: "advice" }).length).toBeLessThanOrEqual(200);
  });
  it("recognises the owner tip's link as the window", () => {
    expect(isMeetLink(MANAGER_DEFAULTS.tips.owner[2])).toBe(true);
    expect(isMeetLink("/profile/edit")).toBe(false);
  });
});

describe("Round 3: Maple's prompts", () => {
  it("asks an owner who to meet by name, with what they get, until it's answered", () => {
    const tip = buildInsights(base, MANAGER_DEFAULTS).find((i) => i.kind === "role");
    expect(tip?.text.startsWith("Sara, tell members")).toBe(true);
    expect(tip?.gain).toMatch(/matches/);
    expect(buildInsights({ ...base, meet: "Bookkeepers" }, MANAGER_DEFAULTS).find((i) => i.kind === "role")).toBeUndefined();
  });
  it("every built-in suggestion says what the member gets", () => {
    const f: MgrFacts = { ...base, photo: false, conns: 0, requests: 2, deadline: { title: "HST", days: 3 } };
    for (const i of buildInsights(f, MANAGER_DEFAULTS)) expect(i.gain, i.kind).toBeTruthy();
  });
  it("the setup checklist includes who to meet and ticks it when answered", () => {
    expect(mapleSetup(base).find((s) => s.key === "meet")?.done).toBe(false);
    expect(mapleSetup({ ...base, meet: "Bookkeepers" }).find((s) => s.key === "meet")?.done).toBe(true);
  });
});
