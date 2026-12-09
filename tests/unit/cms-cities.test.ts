import { describe, expect, it } from "vitest";
import { cityCheck, categoryCheck } from "@/lib/cms-cities";

describe("city checks", () => {
  it("suggests the right spelling for a close miss", () => {
    expect(cityCheck("MISSISSUAGA")).toEqual({ issue: "City looks misspelled", fix: "Mississauga" });
    expect(cityCheck("Torronto")).toEqual({ issue: "City looks misspelled", fix: "Toronto" });
  });
  it("fixes capital letters", () => {
    expect(cityCheck("halifax")).toEqual({ issue: "Capital letters", fix: "Halifax" });
    expect(cityCheck("MISSISSAUGA")).toEqual({ issue: "Capital letters", fix: "Mississauga" });
  });
  it("spots a province typed as a city", () => {
    expect(cityCheck("Ontario")).toEqual({ issue: "A province, not a city", fix: null });
    expect(cityCheck("BC")).toEqual({ issue: "A province, not a city", fix: null });
  });
  it("leaves correct and unknown cities alone", () => {
    for (const c of ["Toronto", "Montréal", "Montreal", "St. John's", "Kitchener", "Moose Jaw", "Smallville", "Hilton", ""]) expect(cityCheck(c)).toBeNull();
  });
});

describe("category check", () => {
  it("flags the catch-all category", () => {
    expect(categoryCheck("Other / Something else")).toBe("Category: Other / Something else");
    expect(categoryCheck("Other")).toBe("Category: Other / Something else");
    expect(categoryCheck("Food and drink")).toBeNull();
  });
});
