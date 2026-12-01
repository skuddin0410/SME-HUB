import { describe, expect, it } from "vitest";
import { decideImage, decideText, textSegments, warningLine, worst, type CsRules } from "@/lib/content-safety/decide";

const R: CsRules = {
  strikes: 3, text_ai: true, image_ai: true, ai_text_strike: 0.85, ai_text_review: 0.6, ai_image_strike: 85, ai_image_review: 60,
  image_strike_labels: ["Explicit", "Non-Explicit Nudity", "Rude Gestures", "Hate Symbols"],
  image_review_labels: ["Swimwear or Underwear", "Weapons"],
};

describe("content safety decisions", () => {
  it("removes text the AI is sure is harassment, and names the reason", () => {
    const v = decideText(R, [{ name: "HARASSMENT_OR_ABUSE", score: 0.93 }, { name: "INSULT", score: 0.7 }], 0.95);
    expect(v.level).toBe("strike");
    expect(v.hit).toBe("Harassment or abuse (93%)");
  });
  it("asks the team when the AI is only fairly sure, and leaves ordinary text alone", () => {
    expect(decideText(R, [{ name: "INSULT", score: 0.7 }], 0.66).level).toBe("review");
    expect(decideText(R, [{ name: "PROFANITY", score: 0.1 }], 0.08).level).toBeNull();
  });
  it("removes nude pictures by label or parent label, and sends swimwear to the team", () => {
    expect(decideImage(R, [{ name: "Exposed Female Nipple", parent: "Explicit", confidence: 97 }]).level).toBe("strike");
    expect(decideImage(R, [{ name: "Middle Finger", parent: "Rude Gestures", confidence: 91 }]).hit).toBe("Middle Finger (91%)");
    expect(decideImage(R, [{ name: "Swimwear or Underwear", parent: "", confidence: 92 }]).level).toBe("review");
    expect(decideImage(R, [{ name: "Explicit", parent: "", confidence: 70 }]).level).toBe("review");
    expect(decideImage(R, [{ name: "Alcohol", parent: "", confidence: 99 }]).level).toBeNull();
  });
  it("keeps the stronger of two verdicts", () => {
    const s = { level: "strike" as const, hit: "a", labels: [] };
    const r = { level: "review" as const, hit: "b", labels: [] };
    expect(worst(r, s)).toBe(s);
    expect(worst(r, { level: null, hit: "", labels: [] })).toBe(r);
  });
  it("splits long text into pieces Comprehend accepts", () => {
    const parts = textSegments("word ".repeat(2000));
    expect(parts.length).toBe(10);
    expect(parts.every((p) => new TextEncoder().encode(p).length <= 990)).toBe(true);
  });
  it("tells the member where they stand", () => {
    expect(warningLine("warning", 1, 3)).toBe("This is warning 1 of 2. 2 more times and your account will be suspended.");
    expect(warningLine("final", 2, 3)).toMatch(/final warning/);
    expect(warningLine("suspended", 3, 3)).toMatch(/suspended/);
  });
});
