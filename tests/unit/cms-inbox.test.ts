import { describe, expect, it } from "vitest";
import { overdue, waited } from "@/lib/cms-inbox";
import { navGroupOpen } from "@/lib/cms-nav";

const NOW = new Date("2026-12-09T12:00:00Z").getTime();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const H = 3_600_000;

describe("waited", () => {
  it("is empty when nothing waits", () => expect(waited(null, NOW)).toBe(""));
  it("counts whole days", () => expect(waited(ago(9 * 24 * H + 5 * H), NOW)).toBe("9 days"));
  it("says 1 day, not 1 days", () => expect(waited(ago(25 * H), NOW)).toBe("1 day"));
  it("falls back to hours and minutes", () => {
    expect(waited(ago(5 * H), NOW)).toBe("5 hours");
    expect(waited(ago(1 * H), NOW)).toBe("1 hour");
    expect(waited(ago(20 * 60_000), NOW)).toBe("20 minutes");
    expect(waited(ago(5_000), NOW)).toBe("1 minute");
  });
});

describe("overdue", () => {
  it("is false under a day and for empty queues", () => {
    expect(overdue(null, NOW)).toBe(false);
    expect(overdue(ago(23 * H), NOW)).toBe(false);
  });
  it("is true once the oldest item waited more than 24 hours", () => expect(overdue(ago(25 * H), NOW)).toBe(true));
});

describe("navGroupOpen", () => {
  const items = [{ href: "/cms/posts" }, { href: "/cms/comments" }];
  it("keeps pinned groups open", () => expect(navGroupOpen({ pinned: true, items }, "/cms/members")).toBe(true));
  it("opens the group holding the current page", () => expect(navGroupOpen({ items }, "/cms/posts/123")).toBe(true));
  it("folds other groups", () => expect(navGroupOpen({ items }, "/cms/members")).toBe(false));
});
