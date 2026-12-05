import { describe, expect, it } from "vitest";
import { progressText, withLevels } from "@/lib/recognition";
import { stepText, summary, audText } from "@/lib/workflows";

describe("Member Recognition wording", () => {
  it("says how far the next level is", () => {
    expect(progressText({ to_next: 1, next: "Contributor", name: "Participant" })).toBe("1 more point to Contributor");
    expect(progressText({ to_next: 4, next: "Contributor", name: "Participant" })).toBe("4 more points to Contributor");
    expect(progressText({ to_next: null, next: null, name: "Legend" })).toBe("Legend is the top level");
  });
  it("describes the reward steps in plain words", () => {
    expect(stepText({ k: "award_points", points: 10, reason: "Course graduate" })).toBe("award 10 points (“Course graduate”)");
    expect(stepText({ k: "event_invite", event: "" })).toContain("not chosen yet");
    expect(stepText({ k: "discount", discount: "summit-25" })).toBe("give the discount “summit-25”");
  });
  it("mentions the level in summaries and audiences", () => {
    const s = summary({ mode: "event", trigger: "level_reached", trigger_cfg: { level: "3" }, audience: {}, schedule: {}, steps: [{ k: "thank_you", text: "Thanks" }], settings: {} });
    expect(s).toContain("reaches a recognition level (level 3)");
    expect(audText({ min_level: 3 })).toBe("they are at recognition level 3 or higher");
  });
  it("adds levels to authors and leaves rows alone if the database is older", async () => {
    const rows = [{ id: "p1", author: { id: "a" } }, { id: "p2", author: { id: "b" } }];
    const ok = { rpc: async () => ({ data: [{ member_id: "a", level: 3, name: "Contributor" }], error: null }) };
    const out = await withLevels(ok, rows);
    expect(out[0].author).toMatchObject({ level: 3, levelName: "Contributor" });
    expect(out[1].author).toEqual({ id: "b" });
    const old = { rpc: async () => ({ data: null, error: { message: "function does not exist" } }) };
    expect(await withLevels(old, rows)).toBe(rows);
  });
});
