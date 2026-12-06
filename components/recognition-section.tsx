import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { progressText, type RecProfile } from "@/lib/recognition";

/** Compact "Recognition" block on a member's profile: level, points, progress, badges. Perks show only to the member. */
export async function RecognitionSection({ memberId, isMe }: { memberId: string; isMe: boolean }) {
  const { supabase } = await getViewer();
  const { data, error } = await supabase.rpc("rec_profile", { p_member: memberId });
  const p = data as RecProfile | null;
  if (error || !p) return null;
  return (
    <section className="card psec recsum" id="recognition" aria-label="Recognition">
      <div className="row" style={{ flexWrap: "wrap" }}>
        <h2 className="grow" style={{ fontSize: 18 }}>Recognition</h2>
        {isMe && <Link className="btn sm ghost" href="/rewards">My rewards</Link>}
      </div>
      <div className="row">
        <span className="reclv" aria-hidden="true">{p.level}</span>
        <div className="stack grow" style={{ gap: 2 }}>
          <strong>Level {p.level} · {p.name}</strong>
          <span className="muted small">{p.points} point{p.points === 1 ? "" : "s"} · {progressText(p)}</span>
        </div>
      </div>
      <div className="recbar" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={progressText(p)}><i style={{ width: `${p.pct}%` }} /></div>
      {p.badges.length > 0 && <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>{p.badges.slice(0, 8).map((b) => <span key={b.label} className="recbadge">{b.label}</span>)}</div>}
      {isMe && p.perks && p.perks.length > 0 && <p className="small">You have {p.perks.length} perk{p.perks.length === 1 ? "" : "s"} waiting. <Link href="/rewards">See them</Link></p>}
    </section>
  );
}
