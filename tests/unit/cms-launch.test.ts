import { describe, expect, it } from "vitest";
import { looksJunk, reasonText } from "@/lib/cms-launch";

describe("likely junk sign-ups", () => {
  it("spots keyboard mashing", () => {
    expect(looksJunk("rgregegh gergth")).toBe(true);
    expect(looksJunk("asdf asdf")).toBe(true);
    expect(looksJunk("qwerty")).toBe(true);
    expect(looksJunk("xx")).toBe(true);
  });
  it("leaves real names alone", () => {
    for (const n of ["Priya Raman", "Kripa Anand", "Maheen Bari", "Ng Wu", "Luc Bouchard", "Tyler Whitecloud", "Nadia Rahman (AI)", "SK Uddin", "Siobhan O'Brien"]) expect(looksJunk(n)).toBe(false);
  });
});

describe("held post reasons", () => {
  it("rewords the old new-member line", () => {
    expect(reasonText("New member (day 2)")).toBe("New member: joined 1 day before posting");
    expect(reasonText("New member (day 1)")).toBe("New member: joined the same day");
    expect(reasonText("New member (day 5)")).toBe("New member: joined 4 days before posting");
    expect(reasonText("Scam words: password")).toBe("Scam words: password");
  });
});
