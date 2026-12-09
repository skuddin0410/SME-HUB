import { describe, expect, it } from "vitest";
import { checkedDate, checkedStale, grantState, torontoToday } from "@/lib/grants-admin";

const TODAY = new Date("2026-12-09T12:00:00Z");

describe("checkedDate", () => {
  it("reads month and year", () => expect(checkedDate("Nov 2026")?.toISOString().slice(0, 10)).toBe("2026-11-01"));
  it("reads full month names and ISO dates", () => {
    expect(checkedDate("September 2026")?.toISOString().slice(0, 10)).toBe("2026-09-01");
    expect(checkedDate("2026-08-15")?.toISOString().slice(0, 10)).toBe("2026-08-15");
  });
  it("gives null for text it can't read", () => {
    expect(checkedDate("recently")).toBeNull();
    expect(checkedDate("")).toBeNull();
  });
});

describe("checkedStale", () => {
  it("is fresh within 90 days", () => {
    expect(checkedStale("Nov 2026", TODAY)).toBe(false);
    expect(checkedStale("Oct 2026", TODAY)).toBe(false);
  });
  it("is stale after 90 days", () => expect(checkedStale("Aug 2026", TODAY)).toBe(true));
  it("treats missing or unreadable dates as needing a check", () => {
    expect(checkedStale("", TODAY)).toBe(true);
    expect(checkedStale("some time ago", TODAY)).toBe(true);
  });
});

describe("grantState", () => {
  it("is shown when active and not closed", () => {
    expect(grantState(true, null, "2026-12-09")).toBe("shown");
    expect(grantState(true, "2026-12-09", "2026-12-09")).toBe("shown");
  });
  it("is closed the day after Closes on", () => expect(grantState(true, "2026-11-30", "2026-12-09")).toBe("closed"));
  it("is hidden when switched off", () => expect(grantState(false, null, "2026-12-09")).toBe("hidden"));
});

describe("torontoToday", () => {
  it("uses Toronto's date, not UTC's", () => expect(torontoToday(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-09"));
});
