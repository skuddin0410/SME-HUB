import Link from "next/link";
import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { SettingsForm } from "@/components/zip/settings-ui";
import { UnstuckSettingsBody } from "@/components/unstuck/team-settings";
import { slotLabel } from "@/lib/unstuck";
import { ago, fetchQuestions } from "@/lib/unstuck-server";

export const metadata = { title: "Get unstuck | SMB Circle team", robots: { index: false } };

type Stats = { questions7: number; waiting: number; answered30: number; owners: number; booked30: number; cancelled30: number };
type Call = { id: string; starts_at: string; status: string; topic: string; peer: { full_name: string | null } | null; member: { full_name: string | null } | null };

/** Update 77: the team's view of Get unstuck. Numbers, questions nobody has answered, owner calls, and the rules. */
export default async function UnstuckTeamPage() {
  const { supabase, gate } = await teamViewer("Get unstuck");
  if (gate) return gate;
  const [st, cfg, open, calls] = await Promise.all([
    supabase.rpc("unstuck_stats").then((r) => (r.error ? null : (r.data as Stats))),
    supabase.from("hub_settings").select("value").eq("key", "unstuck").maybeSingle().then((r) => (r.data?.value ?? {}) as Record<string, unknown>),
    fetchQuestions(supabase, { tab: "open", limit: 60 }),
    supabase.from("peer_calls").select("id, starts_at, status, topic, peer:profiles!peer_calls_peer_id_fkey(full_name), member:profiles!peer_calls_member_id_fkey(full_name)")
      .order("created_at", { ascending: false }).limit(20).then((r) => ((r.data ?? []) as unknown as Call[])),
  ]);
  const waiting = open.filter((q) => q.answers === 0 && Date.now() - new Date(q.createdAt).getTime() > 48 * 3_600_000).slice(0, 10);
  const tiles: [string, number | undefined][] = st ? [
    ["Questions this week", st.questions7], ["No answer after 48 hours", st.waiting], ["Answers marked as helped (30 days)", st.answered30],
    ["Owners offering calls", st.owners], ["Owner calls booked (30 days)", st.booked30], ["Cancelled (30 days)", st.cancelled30],
  ] : [];
  return (
    <TeamWrap>
      <TeamHead title="Get unstuck" text="The forum (members' questions by topic), owner calls between members, and the link to SMB Circle Advisor consultations. Questions and answers go through content safety like every post and comment." />
      {!st ? (
        <div className="card"><p className="small muted">The numbers appear once the database update for Get unstuck (0106) has been run.</p></div>
      ) : (
        <div className="csgrid">{tiles.map(([l, n]) => <div key={l} className="csstat"><b>{n ?? 0}</b><span>{l}</span></div>)}</div>
      )}
      <div className="setgrid" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Questions waiting more than 48 hours</h2>
          {waiting.length ? (
            <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
              {waiting.map((q) => <li key={q.id} className="small"><Link href={`/posts/${q.id}`}>{q.title}</Link> <span className="muted">· {q.who} · {ago(q.createdAt)}</span></li>)}
            </ul>
          ) : <p className="small muted">None. Every recent question has at least one answer.</p>}
        </div>
        <div className="card">
          <h2>Latest owner calls</h2>
          {calls.length ? (
            <div style={{ overflowX: "auto" }}>
              <table className="modtbl" style={{ minWidth: 480 }}>
                <thead><tr><th scope="col">When (ET)</th><th scope="col">Owner</th><th scope="col">Booked by</th><th scope="col">Status</th></tr></thead>
                <tbody>{calls.map((c) => <tr key={c.id}><td>{slotLabel(c.starts_at)}</td><td>{c.peer?.full_name ?? "Member"}</td><td>{c.member?.full_name ?? "Member"}</td><td>{c.status === "booked" ? "Booked" : "Cancelled"}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="small muted">No owner calls booked yet.</p>}
        </div>
      </div>
      <SettingsForm pageKey="unstuck" initial={{ freeCalls: 2, ...cfg }}><UnstuckSettingsBody /></SettingsForm>
    </TeamWrap>
  );
}
