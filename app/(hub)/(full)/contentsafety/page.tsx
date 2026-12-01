import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { ContentSafetyAdmin, type CsMember, type CsReview, type CsRow } from "@/components/safety/content-safety-admin";
import { serviceClient } from "@/lib/supabase/service";
import { awsReady } from "@/lib/content-safety/aws";

export const metadata = { title: "Content safety | SME Hub team", robots: { index: false } };
export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
type P = { id: string; full_name: string | null; avatar_url: string | null; status: string };

/** Update 76: every warning, removal and suspension from the content rules and the AI check, and the rules themselves. */
export default async function ContentSafetyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, gate } = await teamViewer("Content safety");
  if (gate) return gate;
  const tab = ["overview", "review", "log", "members", "rules"].includes(first(sp.tab)) ? first(sp.tab) : "overview";

  const [stats, rules, viol, revs] = await Promise.all([
    supabase.rpc("cs_stats", { p_days: 30 }),
    supabase.from("cs_rules").select("*").eq("id", 1).maybeSingle(),
    supabase.from("cs_violations").select("id, user_id, surface, source, excerpt, hit, image_path, strike_no, outcome, counted, created_at, emailed_at, seen_at, reversed_at, reverse_note").order("created_at", { ascending: false }).limit(300),
    supabase.from("cs_reviews").select("id, user_id, surface, ref_table, ref_id, excerpt, hit, image_path, created_at").is("decided_at", null).order("created_at", { ascending: false }).limit(100),
  ]);
  if (rules.error || stats.error || !rules.data) {
    return (
      <TeamWrap>
        <TeamHead title="Content safety" text="Swearing, abuse, nudity and offensive pictures: stopped or removed automatically, with two warnings before a suspension." />
        <div className="card"><p>Run the database update <b>supabase/migrations/0104_content_safety.sql</b> in Supabase to switch this on.</p></div>
      </TeamWrap>
    );
  }
  const rows = (viol.data ?? []) as Omit<CsRow, "name" | "avatar" | "status" | "img">[];
  const reviews = (revs.data ?? []) as Omit<CsReview, "name" | "avatar" | "img">[];
  const ids = [...new Set([...rows.map((r) => r.user_id), ...reviews.map((r) => r.user_id)])];
  const { data: ps } = ids.length ? await supabase.from("profiles").select("id, full_name, avatar_url, status").in("id", ids) : { data: [] };
  const pm = new Map(((ps ?? []) as P[]).map((p) => [p.id, p]));

  // pictures: a short-lived link for the team only (the files stay private)
  const svc = serviceClient();
  const sign = async (path: string | null) => {
    if (!path || !svc) return null;
    const i = path.indexOf("/");
    const { data } = await svc.storage.from(path.slice(0, i)).createSignedUrl(path.slice(i + 1), 900);
    return data?.signedUrl ?? null;
  };
  const view = await Promise.all(rows.map(async (r) => ({ ...r, name: pm.get(r.user_id)?.full_name ?? "A member", avatar: pm.get(r.user_id)?.avatar_url ?? null, status: pm.get(r.user_id)?.status ?? "active", img: tab === "log" ? await sign(r.image_path) : null })));
  const rv = await Promise.all(reviews.map(async (r) => ({ ...r, name: pm.get(r.user_id)?.full_name ?? "A member", avatar: pm.get(r.user_id)?.avatar_url ?? null, img: tab === "review" ? await sign(r.image_path) : null })));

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
      <TeamHead title="Content safety" text="Swearing, abuse, nudity and offensive pictures are stopped or removed automatically. Everyone gets two warnings; the third time, their account is suspended and hidden. Undo any strike that was a mistake." />
      <ContentSafetyAdmin
        tab={tab}
        stats={stats.data as Record<string, number | boolean>}
        aws={awsReady()}
        rules={rules.data as Record<string, unknown>}
        rows={view}
        reviews={rv}
        members={[...members.values()].sort((a, b) => b.active - a.active || b.last.localeCompare(a.last))}
        strikes={lim}
      />
    </TeamWrap>
  );
}
