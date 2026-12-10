import { describe, expect, it } from "vitest";
import { groupInviteEmail, parseEmails, readGroupForm } from "@/lib/cms-groups";

const PREFIX = "https://x.supabase.co/storage/v1/object/public/media/";
const U = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TYPES = ["Topic", "Industry", "City or region"];

function form(over: Record<string, string | null> = {}) {
  const f = new FormData();
  const base: Record<string, string | null> = {
    name: "Toronto Food Founders", category: "City or region", description: "Owners of bakeries.", rules: "Be kind.",
    cover: "bakery", cover_url: "", join_mode: "request", is_private: null,
  };
  for (const [k, v] of Object.entries({ ...base, ...over })) if (v !== null) f.set(k, v);
  return f;
}

describe("CMS group editor", () => {
  it("reads every field", () => {
    const r = readGroupForm(form(), PREFIX, TYPES);
    expect(r).toEqual({ ok: { name: "Toronto Food Founders", category: "City or region", description: "Owners of bakeries.", rules: "Be kind.", cover: "bakery", cover_url: "", join_mode: "request", is_private: false } });
  });
  it("asks for a name of at least 3 characters", () => {
    expect(readGroupForm(form({ name: " a " }), PREFIX, TYPES)).toEqual({ fields: { name: "Give the group a name of at least 3 characters." } });
  });
  it("keeps the type to one of the site's group types", () => {
    expect("fields" in readGroupForm(form({ category: "Made up" }), PREFIX, TYPES)).toBe(true);
  });
  it("only takes a cover photo from our own storage", () => {
    const good = `${PREFIX}${U}/cover-${U}.jpg`;
    expect(readGroupForm(form({ cover_url: good }), PREFIX, TYPES)).toMatchObject({ ok: { cover_url: good } });
    expect(readGroupForm(form({ cover_url: "https://evil.example/x.jpg" }), PREFIX, TYPES)).toMatchObject({ fields: { cover_url: expect.any(String) } });
  });
  it("falls back to the first picture for an unknown preset", () => {
    expect(readGroupForm(form({ cover: "rocket" }), PREFIX, TYPES)).toMatchObject({ ok: { cover: "nodes" } });
  });
  it("a private group is joined by request or invitation, never open", () => {
    expect(readGroupForm(form({ is_private: "on", join_mode: "open" }), PREFIX, TYPES)).toMatchObject({ fields: { join_mode: expect.any(String) } });
    expect(readGroupForm(form({ is_private: "on", join_mode: "invite" }), PREFIX, TYPES)).toMatchObject({ ok: { is_private: true, join_mode: "invite" } });
  });
  it("keeps rules to 2,000 characters", () => {
    expect(readGroupForm(form({ rules: "x".repeat(2001) }), PREFIX, TYPES)).toMatchObject({ fields: { rules: expect.any(String) } });
  });
});

describe("CMS group invitations by email", () => {
  it("splits on commas, spaces and new lines, lowercases and drops repeats", () => {
    expect(parseEmails("Owner@SunriseBakes.ca, jo@fresh.ca\njo@fresh.ca; bad-one  x@y")).toEqual({ ok: ["owner@sunrisebakes.ca", "jo@fresh.ca"], bad: ["bad-one", "x@y"] });
  });
  it("is empty for empty input", () => {
    expect(parseEmails("  ")).toEqual({ ok: [], bad: [] });
  });
  it("writes an invitation email with the sign-up link and no raw HTML from the group", () => {
    const m = groupInviteEmail({ group: "Food & <Friends>", description: "Swap suppliers.", inviter: "Priya Raman", url: "https://smbcircle.com/auth/sign-up?email=a%40b.ca" });
    expect(m.subject).toBe("Priya Raman invited you to Food & <Friends> on SMB Circle");
    expect(m.html).toContain("Food &amp; &lt;Friends&gt;");
    expect(m.html).not.toContain("<Friends>");
    expect(m.text).toContain("https://smbcircle.com/auth/sign-up?email=a%40b.ca");
  });
});
