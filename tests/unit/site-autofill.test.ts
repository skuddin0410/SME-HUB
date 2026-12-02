import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cleanAi } from "@/lib/site-autofill";

const lists = { categories: ["Food & Drink", "Professional Services"], specialities: { "Food & Drink": ["Bakeries", "Catering"], "Professional Services": ["Accounting"] } };

describe("AI suggestions are only kept when they fit the Hub's rules (lib/site-autofill.ts)", () => {
  it("keeps a category and subcategory from the Hub's own lists, matching case", () => {
    expect(cleanAi({ category: "food & drink", sub: "bakeries", kind: "storefront" }, lists)).toMatchObject({ category: "Food & Drink", sub: "Bakeries", kind: "Storefront" });
  });
  it("matches a category written slightly differently (and / &, punctuation), but nothing else", () => {
    expect(cleanAi({ category: "Food and Drink", sub: "bakeries" }, lists)).toMatchObject({ category: "Food & Drink", sub: "Bakeries" });
    expect(cleanAi({ category: "Food" }, lists)).toEqual({});
  });
  it("drops a made-up category, a subcategory from another category, and an unknown type", () => {
    expect(cleanAi({ category: "Artisanal Bread Studio", sub: "Bakeries", kind: "Franchise" }, lists)).toEqual({});
    expect(cleanAi({ category: "Food & Drink", sub: "Accounting" }, lists)).toEqual({ category: "Food & Drink" });
  });
  it("keeps a real province code and a plain city name, drops the rest", () => {
    expect(cleanAi({ city: "Toronto", province: "on" }, lists)).toEqual({ city: "Toronto", province: "ON" });
    expect(cleanAi({ city: "Halifax", province: "Nova Scotia" }, lists)).toEqual({ city: "Halifax", province: "NS" });
    expect(cleanAi({ city: "<b>Toronto</b>", province: "Nowhere" }, lists)).toEqual({});
  });
  it("too-short text is dropped and long text is clipped to the form's limits", () => {
    expect(cleanAi({ description: "Bread." }, lists)).toEqual({});
    expect(cleanAi({ about: "x".repeat(3000) }, lists).about).toHaveLength(2000);
  });
  it("no AI answer means no suggestions", () => {
    expect(cleanAi(null, lists)).toEqual({});
  });
});
