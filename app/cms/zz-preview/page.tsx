import { AuditRow } from "@/components/cms/audit-row";
import { CmsNav, type NavGroup } from "@/components/cms/client";
import { mergeAudit } from "@/lib/cms-audit-words";
import { canUse, pathArea, type TeamRole } from "@/lib/cms-roles";
import { TABLE, TH } from "@/components/cms/ui";
import type { CmsEvent } from "@/lib/cms-format";

const me = { id: "u1", full_name: "Syed Abdur Rahman", avatar_url: null };
let n = 0;
const ev = (o: Partial<CmsEvent>): CmsEvent => ({ id: ++n, at: "2026-12-09T15:12:00.000Z", source: "cms", actor_id: "u1", action: "update", entity: "companies", entity_id: `e${n}`, data: {}, ...o });
const raw = [
  ev({ action: "group.delete", entity: "groups", entity_id: "g1", at: "2026-12-09T15:12:00.000Z" }),
  ev({ action: "post.hide", entity: "posts", entity_id: "p1", at: "2026-12-09T15:00:00.000Z" }),
  ev({ action: "business.update", entity: "companies", entity_id: "c1", at: "2026-12-09T12:35:05.000Z", data: { name: "SME Business Summit" } }),
  ev({ action: "update", entity: "companies", entity_id: "c1", at: "2026-12-09T12:35:04.000Z", data: { auto: true, changed: { website: { from: "https://smesummit.ca", to: "https://smesummit.ca/2027" }, sub: { from: "", to: "Something else" }, cover_fade: { from: "medium", to: "strong" } } } }),
  ev({ action: "business.status", entity: "companies", entity_id: "c2", at: "2026-12-09T12:28:00.000Z", data: { status: "published" } }),
  ev({ action: "update", entity: "profiles", entity_id: "m1", at: "2026-12-09T12:10:00.000Z", data: { auto: true, row: { full_name: "SKU Uddin" }, changed: { headline: { from: "", to: "Manager" }, member_type: { from: "plus", to: "owner" } } } }),
  ev({ action: "team.role", entity: "team_roles", entity_id: "t1", at: "2026-12-09T11:50:00.000Z", data: { role: "moderator" } }),
  ev({ action: "business.bulk_import", entity: "import_jobs", entity_id: "j1", at: "2026-12-09T11:42:00.000Z", data: { rows: 1, links: 1 } }),
  ev({ action: "member.delete", entity: "profiles", entity_id: "m2", at: "2026-12-08T10:50:00.000Z", data: { name: "Daniel Oakfor" } }),
  ev({ action: "business.delete", entity: "companies", entity_id: "c9", at: "2026-12-08T10:40:00.000Z" }),
];
const names: Record<string, string> = { "groups:g1": "Toronto Food Founders", "posts:p1": "“Anyone tried Square for card payments?” by Priya Raman", "companies:c2": "Cmarketing Inc.", "team_roles:t1": "Nishat A.", "companies:c9": "(no longer exists)" };
const items: [string, string][] = [["/cms", "Dashboard"], ["/cms/activity", "Live activity"], ["/cms/settings/moderation", "Moderation"], ["/cms/settings/contact", "Contact messages"], ["/cms/settings/businesses", "Business approvals"], ["/cms/reports", "Reports"], ["/cms/members", "Members"], ["/cms/connections", "Connections"], ["/cms/staff", "Team"], ["/cms/posts", "Posts"], ["/cms/comments", "Comments"], ["/cms/groups", "Groups"], ["/cms/content/events", "Events"], ["/cms/content/courses", "Courses"], ["/cms/content", "More content"], ["/cms/businesses", "Business listings"], ["/cms/reviews", "Reviews"], ["/cms/workflows", "Workflows"], ["/cms/attendance", "Attendance"], ["/cms/settings", "Settings"], ["/cms/audit", "Audit log"]];
const nav = (role: TeamRole): NavGroup[] => [{ title: role === "moderator" ? "Moderator's menu" : "Editor's menu", pinned: true, items: items.filter(([h]) => canUse(role, pathArea(h))).map(([href, label]) => ({ href, label, icon: <span /> })) }];

export default function P() {
  const events = mergeAudit(raw, 30_000);
  return (
    <div className="grid gap-8 bg-zinc-50 p-6">
      <div id="aud" className="max-w-[1220px] overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <table className={TABLE}><thead><tr><th className={TH}>Date and time</th><th className={TH}>Team member</th><th className={TH}>What they did</th><th className={TH}>Details</th></tr></thead>
          <tbody>{events.map((e) => <AuditRow key={e.id} e={e} name={names[`${e.entity}:${e.entity_id}`] ?? (e.data.name as string) ?? (e.data.row as { full_name?: string })?.full_name ?? null} person={me} />)}</tbody>
        </table>
      </div>
      <div id="nav" className="flex gap-6">
        <div className="w-60 rounded-2xl border border-zinc-200 bg-white p-3"><CmsNav groups={nav("moderator")} /></div>
        <div className="w-60 rounded-2xl border border-zinc-200 bg-white p-3"><CmsNav groups={nav("editor")} /></div>
      </div>
    </div>
  );
}
