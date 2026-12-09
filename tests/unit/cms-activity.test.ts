import { describe, expect, it } from "vitest";
import { collapseEvents, liveLine, liveRefs } from "@/lib/cms-activity";
import type { CmsEvent } from "@/lib/cms-format";

const G = "11111111-1111-4111-8111-111111111111";
const P = "22222222-2222-4222-8222-222222222222";
const A = "33333333-3333-4333-8333-333333333333";
const C = "44444444-4444-4444-8444-444444444444";
let n = 0;
const ev = (o: Partial<CmsEvent>): CmsEvent => ({ id: ++n, at: "2026-12-08T14:51:00Z", source: "hub", actor_id: A, action: "insert", entity: "posts", entity_id: null, data: {}, ...o });
const names = new Map([[`groups:${G}`, "Retail Roundtable"], [`profiles:${P}`, "Priya Raman"], [`companies:${C}`, "Clarke Hardware"]]);

describe("live activity: what changed, by name", () => {
  it("names the group someone joins or leaves", () => {
    expect(liveLine(ev({ entity: "group_members", data: { group_id: G, user_id: A } }), names)).toBe("joined the group Retail Roundtable");
    expect(liveLine(ev({ entity: "group_members", action: "delete", data: { group_id: G, user_id: A } }), names)).toBe("left the group Retail Roundtable");
    expect(liveLine(ev({ entity: "group_members", action: "delete", data: { group_id: G, user_id: P } }), names)).toBe("removed Priya Raman from the group Retail Roundtable");
  });
  it("names the person, business and group in other changes", () => {
    expect(liveLine(ev({ entity: "connections", data: { requester_id: A, addressee_id: P } }), names)).toBe("sent a connection request to Priya Raman");
    expect(liveLine(ev({ entity: "company_reviews", data: { company_id: C, rating: 4 } }), names)).toBe("reviewed Clarke Hardware ★★★★☆");
    expect(liveLine(ev({ entity: "posts", data: { group_id: G, body: "Anyone using Square for catering deposits?" } }), names)).toBe("posted in Retail Roundtable: “Anyone using Square for catering deposits?”");
    expect(liveLine(ev({ entity: "groups", action: "delete", data: { id: G, name: "Retail Roundtable" } }), names)).toBe("deleted the group Retail Roundtable");
  });
  it("says “a group” when the name is unknown", () => {
    expect(liveLine(ev({ entity: "group_members", data: { group_id: "55555555-5555-4555-8555-555555555555", user_id: A } }), names)).toBe("joined a group");
  });
  it("lists what needs a name", () => {
    expect(liveRefs(ev({ entity: "group_members", data: { group_id: G, user_id: P } }))).toEqual([["groups", G], ["profiles", P]]);
  });
});

describe("live activity: bursts become one line", () => {
  it("folds a group delete and its members into one line", () => {
    const list = [
      ev({ entity: "groups", action: "delete", data: { id: G, name: "Retail Roundtable" }, at: "2026-12-08T14:51:05Z" }),
      ...Array.from({ length: 12 }, (_, i) => ev({ entity: "group_members", action: "delete", data: { group_id: G, user_id: `${i}` }, at: "2026-12-08T14:51:04Z" })),
      ev({ entity: "posts", data: { body: "hi" }, at: "2026-12-08T14:40:00Z" }),
    ];
    const out = collapseEvents(list);
    expect(out).toHaveLength(2);
    expect(out[0].more).toHaveLength(12);
    expect(out[0].summary).toBe("and removed its 12 members");
  });
  it("folds repeats of the same change by the same person within two minutes", () => {
    const list = Array.from({ length: 5 }, (_, i) => ev({ entity: "reactions", data: { kind: "like" }, at: `2026-12-08T14:5${i}:00Z` }));
    const out = collapseEvents(list);
    expect(out.length).toBeLessThan(5);
    expect(out[0].more.length).toBeGreaterThan(0);
    expect(collapseEvents([ev({ actor_id: A }), ev({ actor_id: P })])).toHaveLength(2);
  });
});
