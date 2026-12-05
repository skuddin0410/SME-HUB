import Link from "next/link";
import { requireUser } from "@/lib/hub";
import { Crumbs } from "@/components/zip/crumbs";
import { HideRankingSwitch } from "@/components/recognition";
import { SOURCE_LABEL, progressText, type HistoryRow, type RecProfile } from "@/lib/recognition";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/recognition.css";

export const metadata = { title: "My rewards", robots: { index: false } };
export const dynamic = "force-dynamic";

const when = (d: string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", year: "numeric" });

/** My rewards: level and progress, badges, perks, and every point with the contribution that earned it. Private to the member. */
export default async function RewardsPage() {
  const { supabase, userId } = await requireUser();
  const [{ data: prof }, { data: hist }, { data: rewards }] = await Promise.all([
    supabase.rpc("rec_profile", { p_member: userId }),
    supabase.rpc("rec_my_history", { p_limit: 300 }),
    supabase.from("member_rewards").select("id, kind, title, body, href, code, created_at").eq("member_id", userId).order("created_at", { ascending: false }).limit(100),
  ]);
  const p = prof as RecProfile | null;
  const rows = (hist ?? []) as HistoryRow[];
  // links only to posts and comments this member can still open (removed or now-private items show without a link)
  const postIds = [...new Set(rows.filter((r) => r.item_type === "post" && r.item_id).map((r) => r.item_id!))];
  const commentIds = [...new Set(rows.filter((r) => r.item_type === "comment" && r.item_id).map((r) => r.item_id!))];
  const [{ data: posts }, { data: comments }] = await Promise.all([
    postIds.length ? supabase.from("posts").select("id, title, body").in("id", postIds.slice(0, 300)) : Promise.resolve({ data: [] }),
    commentIds.length ? supabase.from("comments").select("id, post_id, body").in("id", commentIds.slice(0, 300)) : Promise.resolve({ data: [] }),
  ]);
  const postOk = new Map(((posts ?? []) as { id: string; title: string | null; body: string }[]).map((x) => [x.id, x]));
  const comOk = new Map(((comments ?? []) as { id: string; post_id: string; body: string }[]).map((x) => [x.id, x]));
  const snip = (s: string) => (s.length > 70 ? s.slice(0, 70).trimEnd() + "…" : s);
  const perks = ((rewards ?? []) as { id: string; kind: string; title: string; body: string; href: string | null; code: string | null; created_at: string }[]);

  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40, maxWidth: 820 }}>
        <div className="pagehead">
          <Crumbs items={[["Your profile", `/members/${userId}`], ["My rewards"]]} />
          <h1>My rewards</h1>
          <p className="muted">Your points, level and perks. Only you can see this page.</p>
        </div>
        {!p ? <div className="card"><p className="muted">Member Recognition is switched off right now.</p></div> : (
          <>
            <section className="card recsum" aria-label="Your level">
              <div className="row" style={{ flexWrap: "wrap" }}>
                <span className="reclv" aria-hidden="true">{p.level}</span>
                <div className="stack grow" style={{ gap: 2 }}>
                  <strong style={{ font: "800 19px var(--display)" }}>{p.name}</strong>
                  <span className="muted">{p.points} point{p.points === 1 ? "" : "s"} · {progressText(p)}</span>
                </div>
                <Link href="/leaderboard" className="btn sm ghost">Top Contributors</Link>
              </div>
              <div className="recbar" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={progressText(p)}><i style={{ width: `${p.pct}%` }} /></div>
              <HideRankingSwitch hidden={!!p.hidden_ranking} />
            </section>

            {(perks.length > 0 || p.badges.length > 0) && (
              <section className="card">
                <h2>Badges and perks</h2>
                {p.badges.length > 0 && <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>{p.badges.map((b) => <span key={b.label} className="recbadge">{b.label}</span>)}</div>}
                <ul className="reclist">
                  {perks.filter((x) => x.kind !== "badge").map((x) => (
                    <li key={x.id}>
                      <div className="stack grow" style={{ gap: 2 }}>
                        <strong>{x.title}</strong>
                        {x.body && <span className="small">{x.body}</span>}
                        {x.code && <span className="small">Your code: <code className="reccode">{x.code}</code></span>}
                        <span className="muted small">{when(x.created_at)}</span>
                      </div>
                      {x.href && x.href !== "/rewards" && <Link className="btn sm" href={x.href}>{x.kind === "event_invite" ? "Open invitation" : x.kind === "course_access" ? "Open the course" : "Open"}</Link>}
                    </li>))}
                </ul>
              </section>
            )}

            <section className="card">
              <h2>How you earned your points</h2>
              <p className="muted small">You get a point the first time another member likes one of your posts or comments, plus rewards and thanks from the team.</p>
              {rows.length === 0 ? <p className="muted">No points yet. Share an answer or a tip: when another owner likes it, you earn your first point.</p> : (
                <ul className="reclist">
                  {rows.map((r) => {
                    const post = r.item_type === "post" && r.item_id ? postOk.get(r.item_id) : undefined;
                    const com = r.item_type === "comment" && r.item_id ? comOk.get(r.item_id) : undefined;
                    const href = post ? `/posts/${post.id}` : com ? `/posts/${com.post_id}#c-${com.id}` : null;
                    const what = post ? snip(post.title || post.body) : com ? snip(com.body) : r.item_type ? `A ${r.item_type} that is no longer available` : null;
                    return (
                      <li key={r.id}>
                        <span className={`recpts${r.points < 0 ? " neg" : ""}`}>{r.points > 0 ? "+" : ""}{r.points}</span>
                        <div className="stack grow" style={{ gap: 2, minWidth: 0 }}>
                          <span>{r.reason}{r.liker ? ` (${r.liker})` : ""}</span>
                          {what && (href ? <Link className="small" href={href}>“{what}”</Link> : <span className="muted small">{what}</span>)}
                          <span className="muted small">{SOURCE_LABEL[r.source] ?? r.source} · {when(r.earned_at)}</span>
                        </div>
                      </li>);
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
