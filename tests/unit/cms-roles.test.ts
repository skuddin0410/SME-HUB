import { describe, expect, it } from "vitest";
import { canUse, deniedText, pathArea } from "@/lib/cms-roles";

describe("CMS roles", () => {
  it("admins can do everything; members nothing", () => {
    for (const a of ["any", "inbox", "members", "posts", "content", "business", "admin"] as const) expect(canUse("admin", a)).toBe(true);
    expect(canUse("member", "any")).toBe(false);
    expect(canUse(undefined, "any")).toBe(false);
  });
  it("moderators look after the inbox, members and posts", () => {
    expect(canUse("moderator", "inbox")).toBe(true);
    expect(canUse("moderator", "members")).toBe(true);
    expect(canUse("moderator", "posts")).toBe(true);
    expect(canUse("moderator", "content")).toBe(false);
    expect(canUse("moderator", "admin")).toBe(false);
  });
  it("editors look after content and business listings", () => {
    expect(canUse("editor", "content")).toBe(true);
    expect(canUse("editor", "business")).toBe(true);
    expect(canUse("editor", "inbox")).toBe(false);
    expect(canUse("editor", "members")).toBe(false);
  });
  it("maps addresses to areas, longest match first, admin when unknown", () => {
    expect(pathArea("/cms")).toBe("any");
    expect(pathArea("/cms/settings/contact")).toBe("inbox");
    expect(pathArea("/cms/settings/contact/abc")).toBe("inbox");
    expect(pathArea("/cms/settings/saved-replies")).toBe("inbox");
    expect(pathArea("/cms/settings/businesses")).toBe("business");
    expect(pathArea("/cms/settings/feed")).toBe("admin");
    expect(pathArea("/cms/members/export")).toBe("admin");
    expect(pathArea("/cms/members/123")).toBe("members");
    expect(pathArea("/cms/content/events/1")).toBe("content");
    expect(pathArea("/cms/workflows")).toBe("admin");
    expect(pathArea("/cms/postsx")).toBe("admin");
  });
  it("says plainly what is missing", () => {
    expect(deniedText("editor")).toBe("Your role (Editor) doesn't include that. Ask an admin if you need it.");
  });
});
