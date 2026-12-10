import { describe, expect, it } from "vitest";
import { prefetchable } from "@/lib/prefetch-intent";

const at = "https://test.smbcircle.com/feed";

describe("prefetchable: which links may load before the click", () => {
  it("allows the Hub's own pages", () => {
    expect(prefetchable("https://test.smbcircle.com/members", at)).toBe("/members");
    expect(prefetchable("/businesses/maple-bakery", at)).toBe("/businesses/maple-bakery");
    expect(prefetchable("/unstuck/forum?topic=money", at)).toBe("/unstuck/forum?topic=money");
  });
  it("never loads pages that change something when they open", () => {
    expect(prefetchable("/notifications", at)).toBeNull(); // marks everything read
    expect(prefetchable("/members/3f2b6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f", at)).toBeNull(); // records a profile view
    expect(prefetchable("/mycard", at)).toBeNull(); // makes the card
    expect(prefetchable("/c/priya-s", at)).toBeNull(); // counts a card open
  });
  it("leaves out sign-in, the team area, files and other sites", () => {
    for (const h of ["/auth/logout", "/auth/login", "/api/vitals", "/cms/members", "/admin", "https://canadiansme.ca/x", "/feed", "/feed#top", "/sitemap.xml", "/deadlines/file.ics"]) {
      expect(prefetchable(h, at)).toBeNull();
    }
  });
});
