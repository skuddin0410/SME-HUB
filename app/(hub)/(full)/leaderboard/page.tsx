import Link from "next/link";
import { requireUser } from "@/lib/hub";
import { ZipAv } from "@/components/zip/bits";
import { HideRankingSwitch } from "@/components/recognition";
import { PERIODS, type BoardRow, type Period } from "@/lib/recognition";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/recognition.css";

export const metadata = { title: "Top Contributors", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Top Contributors: the 10 members who earned the most points in the period, and where I stand. Signed-in members only. */
export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const period: Period = p === "7d" || p === "30d" ? p : "all";
  const { supabase, userId, isStaff } = await requireUser();
  const [{ data, error }, { data: cfg }, { data: me }] = await Promise.all([
    supabase.rpc("rec_leaderboard", { p_period: period }),
    supabase.from("recognition_settings").select("enabled, leaderboard_on").eq("id", 1).maybeSingle(),
    supabase.from("member_settings").select("hide_ranking").eq("member_id", userId).maybeSingle(),
  ]);
  const settings = cfg as { enabled: boolean; leaderboard_on: boolean } | null;
  const rows = (data ?? []) as BoardRow[];
  const top = rows.filter((r) => r.rank <= 10).slice(0, 10);
  const mine = rows.find((r) => r.is_me);
  const hidden = !!(me as { hide_ranking?: boolean } | null)?.hide_ranking;
  const off = !settings?.enabled || (!settings.leaderboard_on && !isStaff);
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40, maxWidth: 720 }}>
        <div className="pagehead">
          <h1>Top Contributors</h1>
          <p className="muted">Members whose posts and answers other owners found most useful. One point for each member who likes your contribution.</p>
        </div>
        {off ? <div className="card"><p className="muted">The leaderboard isn’t available right now. Your own progress is in <Link href="/rewards">My rewards</Link>.</p></div> : (
          <>
            <nav className="row" aria-label="Period" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
              {PERIODS.map(([k, l]) => <Link key={k} className={`chip${period === k ? " on" : ""}`} aria-current={period === k ? "page" : undefined} href={k === "all" ? "/leaderboard" : `/leaderboard?p=${k}`}>{l}</Link>)}
            </nav>
            {isStaff && !settings?.leaderboard_on && <p className="muted small">Hidden from members. You see it because you’re on the team.</p>}
            <section className="card recboard" style={{ padding: 0 }}>
              {error ? <p className="muted" style={{ padding: 16 }}>The leaderboard is almost ready. Please check back soon.</p> : top.length === 0 ? <p className="muted" style={{ padding: 16 }}>No points in this period yet.</p> : (
                <ol>
                  {top.map((r) => (
                    <li key={r.member_id} className={r.is_me ? "me" : ""}>
                      <span className="recrank">{r.rank}</span>
                      <ZipAv name={r.full_name || "Member"} src={r.avatar_url} size="s" />
                      <Link className="grow recname" href={`/members/${r.member_id}`}><strong>{r.full_name || "Member"}</strong>{r.headline && <span className="muted small">{r.headline}</span>}</Link>
                      <span className="recpts">{r.points}<span className="sr"> points</span></span>
                    </li>))}
                </ol>
              )}
            </section>
            <section className="card" style={{ marginTop: 12 }}>
              {hidden ? <p className="small">Your ranking is hidden. Your progress is still in <Link href="/rewards">My rewards</Link>.</p>
                : mine && mine.rank > 10 ? <p className="small">You’re <strong>#{mine.rank}</strong> with <strong>{mine.points}</strong> point{mine.points === 1 ? "" : "s"} in this period.</p>
                : mine ? <p className="small">You’re in the top 10. Nice work.</p>
                : <p className="small">You haven’t earned points in this period yet. Share a practical answer: each member who likes it gives you a point.</p>}
              <HideRankingSwitch hidden={hidden} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
