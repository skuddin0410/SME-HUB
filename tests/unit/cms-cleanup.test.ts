import { describe, expect, it } from "vitest";
import { businessIssues, groupBy, mergeLines, wordDiff } from "@/lib/cms-cleanup";

describe("business field checks", () => {
  it("passes a complete page", () => {
    expect(businessIssues({ city: "Toronto", province: "ON", website: "https://maplebakery.ca" })).toEqual([]);
  });
  it("names each missing or wrong field", () => {
    expect(businessIssues({ city: " ", province: "", website: "" })).toEqual(["No city", "No province", "No website"]);
    expect(businessIssues({ city: "Paris", province: "FR", website: "http://x.ca" })).toEqual(["Province isn’t one of the 13", "Website isn’t a proper https:// address"]);
    expect(businessIssues({ city: "Calgary", province: "ab", website: "https://nodot" })).toEqual(["Website isn’t a proper https:// address"]);
  });
});

describe("edit history differences", () => {
  it("marks removed and added words", () => {
    expect(wordDiff("Looking for a Montréal flour supplier", "Looking for a Québec flour supplier")).toEqual([
      { t: "same", s: "Looking for a " }, { t: "del", s: "Montréal" }, { t: "ins", s: "Québec" }, { t: "same", s: " flour supplier" },
    ]);
  });
  it("keeps punctuation apart from the word before it", () => {
    expect(wordDiff("a supplier.", "a supplier who delivers.")).toEqual([{ t: "same", s: "a supplier" }, { t: "ins", s: " who delivers" }, { t: "same", s: "." }]);
  });
  it("handles added text at the end and empty versions", () => {
    expect(wordDiff("Hi", "Hi there")).toEqual([{ t: "same", s: "Hi" }, { t: "ins", s: " there" }]);
    expect(wordDiff("", "")).toEqual([]);
  });
});

describe("merge summary", () => {
  it("turns table counts into plain lines and counts the rest", () => {
    const r = mergeLines({ "posts.business_id": 3, "business_follows.company_id": 6, "company_reviews.company_id": 1, "business_page_views.company_id": 40 }, "company");
    expect(r.lines).toEqual(["3 posts", "1 review", "6 followers"]);
    expect(r.other).toBe(40);
  });
  it("adds up columns that point at the same thing", () => {
    const r = mergeLines({ "connections.requester_id": 2, "connections.addressee_id": 3, "posts.author_id": 1 }, "member");
    expect(r.lines).toEqual(["1 post", "5 connections"]);
  });
});

describe("grouping", () => {
  it("keeps the first-seen order", () => {
    expect(groupBy([{ k: "b", v: 1 }, { k: "a", v: 2 }, { k: "b", v: 3 }], (x) => x.k).map((g) => g.map((x) => x.v))).toEqual([[1, 3], [2]]);
  });
});
