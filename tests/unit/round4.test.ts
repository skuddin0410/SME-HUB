import { describe, expect, it } from "vitest";
import { draftMessage, expandTerms, isBroad, requestTitle, scoreMatches, type PoolRow } from "@/lib/maple-match-shared";
import { STAGES, deadlineDays, effortOf, fitOf, rankMatches, urgencyOf, type Grant } from "@/lib/grants";
import { saveWords } from "@/components/save-feedback";

const row = (o: Partial<PoolRow>): PoolRow => ({
  id: "a", full_name: "Ana", headline: "", location: "Toronto, ON", avatar_url: null, profile_type: null, plan: null, helps: [], availability: [], biz: null,
  hit_helps: false, hit_headline: false, hit_biz: false, post_hits: 0, rec_hits: 0, recs: 0, last_active: null, ...o,
});

describe("Round 4: Maple matchmaking", () => {
  it("asks a clarifying question when the request is too broad", () => {
    expect(isBroad("who can help me?")).toBe(true);
    expect(isBroad("who can help me with bookkeeping?")).toBe(false);
  });
  it("expands a request to related words (semantic matching)", () => {
    const t = expandTerms("I need a bookkeeper");
    expect(t.some((x) => /account/.test(x))).toBe(true);
  });
  it("ranks what people help with above headlines, leaves out 'not a match', and explains why", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    const rows = [
      row({ id: "h", full_name: "Headline only", hit_headline: true, headline: "Bookkeeper", last_active: "2026-12-02T00:00:00Z" }),
      row({ id: "x", full_name: "Helper", hit_helps: true, helps: ["Bookkeeping"], availability: ["Quick calls"], last_active: "2026-12-01T00:00:00Z" }),
      row({ id: "b", full_name: "Bad", hit_helps: true, helps: ["Bookkeeping"] }),
      row({ id: "n", full_name: "Nothing" }),
    ];
    const S = scoreMatches(rows, ["bookkeeping"], { now, bad: new Set(["b"]), city: "Toronto, ON" });
    expect(S.map((s) => s.row.id)).toEqual(["x", "h"]);
    expect(S[0].why[0]).toContain("Bookkeeping");
    expect(S[0].why.length).toBeLessThanOrEqual(3);
  });
  it("writes a request title and a message draft the member can edit", () => {
    expect(requestTitle("Who can help me with a commercial lease in Calgary?")).toBe("A commercial lease in Calgary");
    expect(draftMessage("Ana", "Need a bookkeeper", "")).toMatch(/^Hi Ana, I found you through Maple/);
  });
});

const g = (o: Partial<Grant>): Grant => ({ id: "p", name: "Test program", by_org: "Gov", type: "grant", amount: "$10,000", use_for: "Equipment for bakeries", prov: "CA", deadline: "Ongoing", checked: "", fit: "", who: [], how: ["a", "b", "c"], url: null, ...o });

describe("Round 4: Grant Finder as a funding action system", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  it("has the five tracker stages", () => {
    expect(STAGES).toEqual(["Saved", "Preparing", "Submitted", "Decision pending", "Completed"]);
  });
  it("works out deadline urgency", () => {
    expect(deadlineDays("Ongoing", now)).toBeNull();
    expect(urgencyOf("December 10, 2026", now).level).toBe("soon");
    expect(urgencyOf("January 10, 2027", now).level).toBe("month");
    expect(urgencyOf("June 1, 2027", now).level).toBe("later");
    expect(urgencyOf("November 1, 2026", now).label).toBe("Closed");
  });
  it("rates effort by the kind of funding", () => {
    expect(effortOf(g({ type: "tax" }))).toBe("Low");
    expect(effortOf(g({ type: "grant", how: ["a", "b", "c", "d"] }))).toBe("High");
  });
  it("says Strong, Moderate or Possible with a reason, and what is missing from the profile", () => {
    const strong = fitOf(g({ prov: "ON" }), { prov: "ON", industry: "Bakery", team: "4" }, now);
    expect(strong.level).toBe("Strong");
    expect(strong.reason).toMatch(/Ontario/);
    const possible = fitOf(g({ use_for: "Clean tech" }), { prov: null, industry: "", team: "" }, now);
    expect(possible.level).toBe("Possible");
    expect(possible.missing).toEqual(["Your city and province", "Your industry", "Your team size"]);
  });
  it("hides programs marked Not relevant and puts closed ones last", () => {
    const all = [g({ id: "closed", deadline: "November 1, 2026", prov: "ON" }), g({ id: "a" }), g({ id: "hide" })];
    const R = rankMatches(all, { prov: "ON", industry: "", team: "" }, ["hide"], now);
    expect(R.map((x) => x.p.id)).toEqual(["a", "closed"]);
  });
});

describe("Round 4: every save is confirmed", () => {
  it("turns a button's label into its busy and done words", () => {
    expect(saveWords("Save changes")).toEqual({ busy: "Saving…", done: "Saved" });
    expect(saveWords("Publish")?.busy).toBe("Publishing…");
    expect(saveWords("Submit for review")?.done).toBe("Submitted");
    expect(saveWords("Update")?.busy).toBe("Updating…");
  });
});
