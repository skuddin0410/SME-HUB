import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { ContentSafetyAdmin, type CsMember, type CsRow } from "@/components/safety/content-safety-admin";

export const metadata = { title: "Content safety | SMB Circle team", robots: { index: false } };
export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
type P = { id: string; full_name: string | null; avatar_url: string | null; status: string };

/** Update 76: every warning and suspension from the content rules, and the rules themselves. */
export default async function ContentSafetyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, gate } = await teamViewer("Content safety");
  if (gate) return gate;
  const tab = ["overview", "log", "members", "rules"].includes(first(sp.tab)) ? first(sp.tab) : "overview";

  const [stats, rules, viol] = await Promise.all([
    supabase.rpc("cs_stats", { p_days: 30 }),
    supabase.from("cs_rules").select("*").eq("id", 1).maybeSingle(),
    supabase.from("cs_violations").select("id, user_id, surface, source, excerpt, hit, strike_no, outcome, counted, created_at, emailed_at, seen_at, reversed_at, reverse_note").order("created_at", { ascending: false }).limit(300),
  ]);
  if (rules.error || stats.error || !rules.data) {
    return (
      <TeamWrap>
        <TeamHead title="Content safety" text="Swearing, sexual remarks and abuse are stopped automatically, with two warnings before a suspension." />
        <div className="card"><p>Run the database update <b>supabase/migrations/0104_content_safety.sql</b> in Supabase to switch this on.</p></div>
      </TeamWrap>
    );
  }
  const rows = (viol.data ?? []) as Omit<CsRow, "name" | "avatar" | "status">[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const { data: ps } = ids.length ? await supabase.from("profiles").select("id, full_name, avatar_url, status").in("id", ids) : { data: [] };
  const pm = new Map(((ps ?? []) as P[]).map((p) => [p.id, p]));
  const view = rows.map((r) => ({ ...r, name: pm.get(r.user_id)?.full_name ?? "A member", avatar: pm.get(r.user_id)?.avatar_url ?? null, status: pm.get(r.user_id)?.status ?? "active" }));

  const lim = (rules.data as { strikes: number }).strikes;
  const members = new Map<string, CsMember>();
  for (const r of view) {
    const m = members.get(r.user_id) ?? { id: r.user_id, name: r.name, avatar: r.avatar, status: r.status, active: 0, total: 0, last: r.created_at };
    m.total += 1;
    if (r.counted && !r.reversed_at) m.active += 1;
    members.set(r.user_id, m);
  }

  return (
    <TeamWrap>
      <TeamHead title="Content safety" text="Swearing, sexual remarks, slurs, threats and abuse aimed at someone are stopped before anyone sees them. Everyone gets two warnings; the third time, their account is suspended and hidden. Undo any strike that was a mistake." />
      <ContentSafetyAdmin
        tab={tab}
        stats={stats.data as Record<string, number | boolean>}
        rules={rules.data as Record<string, unknown>}
        rows={view}
        members={[...members.values()].sort((a, b) => b.active - a.active || b.last.localeCompare(a.last))}
        strikes={lim}
      />
    </TeamWrap>
  );
}
