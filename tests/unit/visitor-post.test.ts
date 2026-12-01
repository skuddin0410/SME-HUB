import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VisitorPost } from "@/components/zip/visitor-home";
import type { Post } from "@/lib/hub";

// Signed-out visitors must see post photos the same way members do: whole, never cropped, and all of them.
const base = {
  id: "p1", body: "Please vote", title: "", kind: "update", created_at: new Date().toISOString(),
  author: { id: "a1", full_name: "Nadia Rahman", headline: "Manager", avatar_url: null },
  group: null, counts: {}, likes: 0, comments: 0, poll: null,
  cover_url: null, image_url: null, images: [], video_url: null, video_poster: null,
} as unknown as Post;
const html = (over: Partial<Post>) => renderToStaticMarkup(createElement(VisitorPost, { p: { ...base, ...over } as Post }));

describe("VisitorPost media", () => {
  it("shows a single photo whole (object-contain), not cropped to a fixed height", () => {
    const out = html({ image_url: "/tall.jpg" });
    expect(out).toContain('src="/tall.jpg"');
    expect(out).toContain("object-contain");
    expect(out).not.toMatch(/class="pic"/);
  });
  it("shows every photo of a multi-photo post, not only the first", () => {
    const out = html({ image_url: "/a.jpg", images: ["/a.jpg", "/b.jpg", "/c.jpg"] });
    for (const f of ["/a.jpg", "/b.jpg", "/c.jpg"]) expect(out).toContain(`src="${f}"`);
  });
  it("hides the cover when the post has its own photo, so the picture never shows twice", () => {
    const out = html({ cover_url: "/cover.jpg", image_url: "/photo.jpg" });
    expect(out).not.toContain('src="/cover.jpg"');
    expect(out).toContain('src="/photo.jpg"');
  });
});
