import { describe, expect, it } from "vitest";
import { pageMeta, SHARE_CARD } from "@/lib/seo";

describe("link previews", () => {
  it("a page without its own picture shares the SMB Circle card", () => {
    const m = pageMeta({ title: "Home", description: "Hello", path: "/" });
    expect(m.openGraph?.images).toEqual([SHARE_CARD]);
    expect(m.twitter).toMatchObject({ card: "summary_large_image", images: [SHARE_CARD.url] });
  });
  it("a page with its own picture keeps it", () => {
    const m = pageMeta({ title: "Ana", description: "Owner", path: "/in/ana", image: "https://x.test/a.jpg" });
    expect(m.openGraph?.images).toEqual([{ url: "https://x.test/a.jpg" }]);
  });
});
