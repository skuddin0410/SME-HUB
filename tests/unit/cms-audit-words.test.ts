import { describe, expect, it } from "vitest";
import { auditChangeList, auditFacts, auditSentence, changesOf, mergeAudit, storedName, valueWords } from "@/lib/cms-audit-words";
import type { CmsEvent } from "@/lib/cms-format";

let n = 0;
const ev = (o: Partial<CmsEvent>): CmsEvent => ({ id: ++n, at: "2026-12-09T15:00:00.000Z", source: "cms", actor_id: "a", action: "update", entity: "companies", entity_id: "x", data: {}, ...o });

describe("audit log sentences", () => {
  it("names what was deleted, instead of showing an id", () => {
    expect(auditSentence(ev({ action: "group.delete", entity: "groups" }), "Toronto Food Founders")).toEqual({ verb: "Deleted the group", name: "Toronto Food Founders" });
    expect(auditSentence(ev({ action: "post.hide", entity: "posts" }), null)).toEqual({ verb: "Hid a post", name: null });
    expect(auditSentence(ev({ action: "group.transfer", entity: "groups" }), "Toronto Food Founders")).toEqual({ verb: "Transferred ownership of the group", name: "Toronto Food Founders" });
    expect(auditSentence(ev({ action: "business.merge", entity: "companies" }), "Maple Bakery")).toEqual({ verb: "Merged a duplicate into the business page", name: "Maple Bakery" });
    expect(auditSentence(ev({ action: "group.add_member", entity: "group_members" }), "Toronto Food Founders")).toEqual({ verb: "Added a member to the group", name: "Toronto Food Founders" });
  });
  it("says what a status change did", () => {
    expect(auditSentence(ev({ action: "business.status", data: { status: "published" } }), "Cmarketing Inc.").verb).toBe("Published the business page");
    expect(auditSentence(ev({ action: "business.status", data: { status: "rejected" } }), "X").verb).toBe("Did not approve the business page");
  });
  it("words automatic entries and team changes", () => {
    expect(auditSentence(ev({ action: "update", entity: "profiles", data: { auto: true } }), "SKU Uddin")).toEqual({ verb: "Changed the member", name: "SKU Uddin" });
    expect(auditSentence(ev({ action: "insert", entity: "hub_events", data: { auto: true } }), null).verb).toBe("Added an event");
    expect(auditSentence(ev({ action: "team.role", entity: "team_roles", data: { role: "editor" } }), "Zeenath")).toEqual({ verb: "Made an editor:", name: "Zeenath" });
    expect(auditSentence(ev({ action: "business.bulk_import", entity: "import_jobs" }), null).verb).toBe("Imported companies from Excel");
    expect(auditSentence(ev({ action: "event.flagship", entity: "hub_events" }), "Summit")).toEqual({ verb: "Made a flagship event:", name: "Summit" });
  });
  it("finds the stored name", () => {
    expect(storedName(ev({ data: { name: "Daniel Oakfor" } }))).toBe("Daniel Oakfor");
    expect(storedName(ev({ data: { auto: true, row: { id: "1", name: "SME Business Summit" } } }))).toBe("SME Business Summit");
    expect(storedName(ev({ data: {} }))).toBeNull();
  });
});

describe("audit log changes", () => {
  it("uses labels people know, and skips noise", () => {
    const e = ev({ data: { auto: true, changed: {
      status: { from: "pending", to: "published" }, cover_fade: { from: "medium", to: "strong" }, sub: { from: "", to: "Something else" },
      logo_url: { from: null, to: "https://x.supabase.co/a/logo-1.png" }, hours: { from: {}, to: { mon: [] } }, updated_at: { from: "a", to: "b" }, show_email: { from: false, to: true },
    } } });
    expect(auditChangeList(e)).toEqual([
      { label: "Status", from: "Waiting for approval", to: "Published" },
      { label: "Cover fade", from: "Medium", to: "Strong" },
      { label: "Speciality", from: "empty", to: "Something else" },
      { label: "Logo", from: "empty", to: "a picture" },
      { label: "Opening hours", from: "", to: "changed" },
      { label: "Email shown", from: "No", to: "Yes" },
    ]);
  });
  it("words plans, roles and long text", () => {
    expect(valueWords("member_type", "elite")).toBe("Plus");
    expect(valueWords("role", "moderator")).toBe("Moderator");
    expect(valueWords("bio", "x".repeat(100))).toHaveLength(58);
  });
  it("lists the facts a team action stored", () => {
    expect(auditFacts(ev({ action: "business.bulk_import", data: { rows: 1, links: 1 } }))).toEqual(["1 company added, 1 web link"]);
    expect(auditFacts(ev({ action: "business.manual_add", data: { name: "X", draft: true } }))).toEqual(["Saved as a draft"]);
    expect(auditFacts(ev({ action: "x.y", data: { auto: true, row: {} } }))).toEqual([]);
  });
});

describe("one change, one line", () => {
  it("folds the automatic entry into the team's own entry", () => {
    const team = ev({ id: 100, action: "business.update", at: "2026-12-09T15:00:05.000Z", data: { name: "SME" } });
    const auto = ev({ id: 101, action: "update", at: "2026-12-09T15:00:04.000Z", data: { auto: true, changed: { website: { from: "a.ca", to: "b.ca" } } } });
    const other = ev({ id: 102, action: "update", entity_id: "y", data: { auto: true } });
    const m = mergeAudit([team, auto, other]);
    expect(m.map((x) => x.id)).toEqual([100, 102]);
    expect(changesOf(m[0])).toEqual([{ label: "Website", from: "a.ca", to: "b.ca" }]);
  });
  it("keeps entries apart when they are far apart in time or by different people", () => {
    const team = ev({ id: 200, action: "business.update", at: "2026-12-09T15:00:00.000Z" });
    const late = ev({ id: 201, at: "2026-12-09T15:05:00.000Z", data: { auto: true } });
    const someoneElse = ev({ id: 202, actor_id: "b", data: { auto: true } });
    expect(mergeAudit([team, late, someoneElse]).map((x) => x.id)).toEqual([200, 201, 202]);
  });
});
