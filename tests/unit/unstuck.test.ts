import { describe, expect, it } from "vitest";
import { NO_HOURS, isTopic, openSlots, torontoTime, weekOf, type Hours } from "@/lib/unstuck";

const NOW = Date.parse("2026-12-01T12:00:00Z"); // Tuesday, 7:00 am in Toronto
const tuePm: Hours = { ...NO_HOURS, tue: { am: false, pm: true } };

describe("Toronto time", () => {
  it("turns a Toronto clock time into the right instant in winter and summer", () => {
    expect(new Date(torontoTime(2026, 1, 5, 540)).toISOString()).toBe("2026-01-05T14:00:00.000Z");
    expect(new Date(torontoTime(2026, 7, 6, 540)).toISOString()).toBe("2026-07-06T13:00:00.000Z");
  });
  it("finds the Monday of the week, like the database", () => {
    expect(weekOf(Date.parse("2026-12-06T20:00:00Z"))).toBe("2026-11-30"); // Sunday afternoon
    expect(weekOf(Date.parse("2026-12-08T18:00:00Z"))).toBe("2026-12-07");
  });
});

describe("openSlots", () => {
  it("offers 20-minute calls with a 10-minute gap, at least 12 hours ahead and within 2 weeks", () => {
    const s = openSlots({ hours: tuePm, len: 20, perWeek: 5, taken: [] }, NOW);
    expect(s[0]).toBe("2026-12-08T18:00:00.000Z"); // today's afternoon is too soon; next Tuesday 1:00 pm
    expect(s).toContain("2026-12-08T21:30:00.000Z"); // 4:30 pm, ends 4:50
    expect(s.every((x) => Date.parse(x) <= NOW + 14 * 86_400_000)).toBe(true);
  });
  it("offers no more times in a week once the owner's calls for that week are booked", () => {
    expect(openSlots({ hours: tuePm, len: 20, perWeek: 1, taken: [["2026-12-08T18:30:00.000Z", 20]] }, NOW)).toEqual([]);
  });
  it("leaves out a booked time and counts it toward the week", () => {
    const s = openSlots({ hours: tuePm, len: 20, perWeek: 5, taken: [["2026-12-08T18:30:00.000Z", 20]] }, NOW);
    expect(s).not.toContain("2026-12-08T18:30:00.000Z");
    expect(s.slice(0, 2)).toEqual(["2026-12-08T18:00:00.000Z", "2026-12-08T19:00:00.000Z"]);
  });
  it("offers nothing when no hours are open", () => {
    expect(openSlots({ hours: NO_HOURS, len: 20, perWeek: 5, taken: [] }, NOW)).toEqual([]);
  });
});

describe("topics", () => {
  it("accepts only the 8 topics", () => {
    expect(isTopic("tax")).toBe(true);
    expect(isTopic("crypto")).toBe(false);
  });
});
