import { describe, expect, it } from "vitest";
import { goesOut, readSchedule, scheduleDays, scheduleTimes } from "@/lib/cms-schedule";

// Thu Dec 10, 2026, 10:20 am in Toronto
const NOW = "2026-12-10T15:20:00.000Z";

function form(over: Record<string, string> = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ body: "Our December mixer is open.", date: "2026-12-11", time: "09:00", visibility: "public", ...over })) f.set(k, v);
  return f;
}

describe("schedule a post: days and times", () => {
  it("starts today in Toronto, never earlier", () => {
    const d = scheduleDays(NOW, 14);
    expect(d[0]).toMatchObject({ date: "2026-12-10", today: true, label: "Thu" });
    expect(d[1]).toMatchObject({ date: "2026-12-11", label: "Fri" });
    expect(d).toHaveLength(14);
  });
  it("still says today late in the evening, when it is already tomorrow in UTC", () => {
    expect(scheduleDays("2026-12-11T03:30:00.000Z", 1)[0].date).toBe("2026-12-10");
  });
  it("only offers times still ahead today, and every time on later days", () => {
    expect(scheduleTimes("2026-12-10", NOW)[0]).toBe("10:30");
    expect(scheduleTimes("2026-12-10", "2026-12-10T15:27:00.000Z")[0]).toBe("11:00");
    expect(scheduleTimes("2026-12-11", NOW)[0]).toBe("06:00");
    expect(scheduleTimes("2026-12-11", NOW).at(-1)).toBe("22:00");
  });
});

describe("schedule a post: reading the form", () => {
  it("turns a Toronto day and time into UTC", () => {
    expect(readSchedule(form(), NOW)).toEqual({ ok: { body: "Our December mixer is open.", visibility: "public", at: "2026-12-11T14:00:00.000Z" } });
  });
  it("refuses an empty post, a time that has passed, and more than 90 days ahead", () => {
    expect(readSchedule(form({ body: "  " }), NOW)).toEqual({ error: "Write the post first." });
    expect(readSchedule(form({ date: "2026-12-10", time: "09:00" }), NOW)).toEqual({ error: "Pick a time that hasn’t passed yet." });
    expect(readSchedule(form({ date: "2027-04-01" }), NOW)).toEqual({ error: "Pick a day within the next 90 days." });
  });
  it("keeps the audience to the two choices", () => {
    expect(readSchedule(form({ visibility: "connections" }), NOW)).toMatchObject({ ok: { visibility: "public" } });
    expect(readSchedule(form({ visibility: "members" }), NOW)).toMatchObject({ ok: { visibility: "members" } });
  });
});

describe("schedule a post: the line people read", () => {
  it("says the day and Toronto time", () => {
    expect(goesOut("2026-12-11T14:00:00.000Z")).toBe("Fri, Dec 11 at 9:00 am ET");
    expect(goesOut("2026-12-14T17:30:00.000Z")).toBe("Mon, Dec 14 at 12:30 pm ET");
  });
});
