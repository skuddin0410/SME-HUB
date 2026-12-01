import { describe, expect, it } from "vitest";
import { cleanSamples, routeOf } from "@/lib/speed";

describe("routeOf: one name per kind of page, never a member's id or name", () => {
  it("keeps plain section pages", () => {
    expect(routeOf("/feed")).toBe("/feed");
    expect(routeOf("/")).toBe("/");
    expect(routeOf("/unstuck/forum?topic=money")).toBe("/unstuck/forum");
  });
  it("hides ids and slugs", () => {
    expect(routeOf("/members/3f2b6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f")).toBe("/members/[id]");
    expect(routeOf("/posts/3f2b6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f")).toBe("/posts/[id]");
    expect(routeOf("/businesses/maple-bakery")).toBe("/businesses/[slug]");
    expect(routeOf("/groups/toronto-founders/members")).toBe("/groups/[slug]/members");
    expect(routeOf("/c/priya-s")).toBe("/c/[slug]");
    expect(routeOf("/messages/12345")).toBe("/messages/[id]");
  });
  it("is short and safe for anything odd", () => {
    expect(routeOf("")).toBe("/");
    expect(routeOf("not a path")).toBe("/");
    expect(routeOf("/" + "a".repeat(300)).length).toBeLessThanOrEqual(120);
  });
});

describe("cleanSamples: only sensible timings get through", () => {
  it("keeps good ones and names the page", () => {
    expect(cleanSamples([{ m: "NAV", v: 412.7, p: "/members/3f2b6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f", mob: true }])).toEqual([{ metric: "NAV", value: 413, route: "/members/[id]", mobile: true }]);
    expect(cleanSamples([{ m: "CLS", v: 0.0812, p: "/feed" }])).toEqual([{ metric: "CLS", value: 0.081, route: "/feed", mobile: false }]);
  });
  it("drops unknown metrics, bad numbers and too many", () => {
    expect(cleanSamples([{ m: "XSS", v: 1, p: "/" }, { m: "LCP", v: -5, p: "/" }, { m: "LCP", v: 999999, p: "/" }, { m: "INP", v: "fast", p: "/" }])).toEqual([]);
    expect(cleanSamples(Array.from({ length: 50 }, () => ({ m: "FCP", v: 100, p: "/feed" }))).length).toBe(20);
    expect(cleanSamples("nope")).toEqual([]);
  });
});
