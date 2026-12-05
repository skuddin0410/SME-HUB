import { describe, expect, it } from "vitest";
import { schedText, stepText, summary, type Workflow } from "@/lib/workflows";

const base: Pick<Workflow, "mode" | "trigger" | "trigger_cfg" | "audience" | "schedule" | "steps" | "settings"> = {
  mode: "event", trigger: "exhibitor_confirmed", trigger_cfg: {}, audience: {}, schedule: {}, settings: {},
  steps: [{ k: "group_add", group: "show_group" }, { k: "message", text: "Hi" }, { k: "delay", days: 3 }, { k: "check", test: "biz_incomplete" }, { k: "message", text: "Reminder" }],
};

describe("workflow summary (Dec 5)", () => {
  it("reads the exhibitor journey in plain English", () => {
    expect(summary(base)).toBe(
      "When a business is confirmed as an exhibitor: give access to the show’s exhibitor group, then send a prepared message from the team account, then wait 3 days, then check they still qualify, then only continue if the business profile is still missing details, then send a prepared message from the team account.",
    );
  });
  it("describes schedules with the time zone", () => {
    expect(schedText({ kind: "weekly", dow: 1, time: "10:00", tz: "America/Toronto" })).toBe("Every Monday at 10:00 Eastern time");
    expect(schedText({ kind: "once", date: "2027-01-05", time: "09:30", tz: "America/Vancouver" })).toBe("Once on 2027-01-05 at 09:30 Pacific time");
  });
  it("says the audience and the cooldown", () => {
    const s = summary({ ...base, mode: "schedule", trigger: "", schedule: { kind: "weekly", dow: 1, time: "10:00", include_processed: true }, audience: { inactive_days: 30 }, settings: { cooldown_days: 28 }, steps: [{ k: "message", text: "x" }] });
    expect(s).toBe("Every Monday at 10:00 Eastern time, for everyone in the audience, if they haven’t been active for 30 days: send a prepared message from the team account. Nobody gets it more than once every 28 days.");
  });
  it("words waits around events", () => {
    expect(stepText({ k: "delay_until", ref: "event_start", hours: -24 })).toBe("wait until 24 hours before the event starts");
    expect(stepText({ k: "if", test: "attended", then: [{ k: "notify", text: "" }], else: [{ k: "check", test: "replay_available" }] })).toBe("if they attended: send a notification; otherwise: only continue if a replay is available");
  });
});
