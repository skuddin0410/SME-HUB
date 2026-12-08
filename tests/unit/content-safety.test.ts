import { describe, expect, it } from "vitest";
import { warningLine, whyText } from "@/lib/content-safety/decide";

describe("content safety wording", () => {
  it("tells the member where they stand", () => {
    expect(warningLine("warning", 1, 3)).toBe("This is warning 1 of 2. 2 more times and your account will be suspended.");
    expect(warningLine("final", 2, 3)).toMatch(/final warning/);
    expect(warningLine("suspended", 3, 3)).toMatch(/suspended/);
    expect(warningLine("warning", 1, 2)).toBe("This is warning 1 of 1. One more time and your account will be suspended.");
  });
  it("names the reason in plain words", () => {
    expect(whyText("insult", "you moron")).toBe("abusive language aimed at someone");
    expect(whyText("words", "fuck")).toBe("offensive language");
    expect(whyText("team", "shut up")).toBe("content the SMB Circle team removed (“shut up”)");
  });
});
