import { describe, expect, it } from "vitest";
import { aAn, CMS_PLANS, optionLabel, planLabel, plural } from "@/lib/cms-words";

describe("plural", () => {
  it("says 1 post, not 1 posts", () => expect(plural(1, "post")).toBe("1 post"));
  it("adds s, es or ies", () => {
    expect(plural(3, "star")).toBe("3 stars");
    expect(plural(2, "business")).toBe("2 businesses");
    expect(plural(2, "reply")).toBe("2 replies");
    expect(plural(0, "review")).toBe("0 reviews");
  });
  it("takes a given plural", () => expect(plural(2, "person", "people")).toBe("2 people"));
  it("writes thousands the Canadian way", () => expect(plural(1200, "member")).toBe("1,200 members"));
});

describe("aAn", () => {
  it("uses an before a vowel sound", () => {
    expect(aAn("event")).toBe("an event");
    expect(aAn("help article")).toBe("a help article");
    expect(aAn("hour")).toBe("an hour");
  });
  it("keeps a before a 'you' sound", () => {
    expect(aAn("user")).toBe("a user");
    expect(aAn("unique offer")).toBe("a unique offer");
    expect(aAn("update")).toBe("an update");
  });
});

describe("plans", () => {
  it("offers each plan once: Free, Plus, Advisor", () => expect(Object.values(CMS_PLANS)).toEqual(["Free", "Plus", "Advisor"]));
  it("reads the old elite plan as Plus", () => {
    expect(planLabel("elite")).toBe("Plus");
    expect(planLabel("owner")).toBe("Free");
  });
});

describe("optionLabel", () => {
  it("shows the option's words", () => expect(optionLabel("start", [["start", "Getting started"]])).toBe("Getting started"));
  it("gives null when there is no option", () => {
    expect(optionLabel("x", [["start", "Getting started"]])).toBeNull();
    expect(optionLabel("x", undefined)).toBeNull();
  });
});
