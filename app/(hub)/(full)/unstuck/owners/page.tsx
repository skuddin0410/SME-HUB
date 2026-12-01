import Link from "next/link";
import { requireUser } from "@/lib/hub";
import { TOPICS, isTopic, openSlots, topicLabel, type TopicKey } from "@/lib/unstuck";
import { myIndustry, peerDirectory } from "@/lib/unstuck-server";
import { ZipAv } from "@/components/zip/bits";
import { BookPeer } from "@/components/unstuck/book-peer";
import { Crumbs } from "@/components/zip/crumbs";

export const metadata = { title: "Talk to an owner like you · Get unstuck", robots: { index: false } };

/** Update 77: owners who offer short calls, owners in the member's own industry first, with their next open times. */
export default async function OwnersPage({ searchParams }: { searchParams: Promise<{ topic?: string; all?: string; q?: string }> }) {
  const sp = await searchParams;
  const topic: TopicKey | null = isTopic(sp.topic) ? sp.topic : null;
  const postId = /^[0-9a-f-]{36}$/i.test(sp.q ?? "") ? sp.q! : null;
  const { supabase, userId } = await requireUser();
  const [all, industry] = await Promise.all([peerDirectory(supabase, topic), myIndustry(supabase, userId)]);
  const mineOnly = !!industry && sp.all !== "1";
  const peers = all
    .filter((p) => !mineOnly || p.industry === industry)
    .map((p) => ({ p, slots: openSlots(p) }))
    .sort((a, b) => (a.slots[0] ?? "9").localeCompare(b.slots[0] ?? "9"));
  const href = (p: { topic?: string | null; all?: boolean }) => {
    const u = new URLSearchParams();
    const t = p.topic === undefined ? topic : p.topic;
    if (t) u.set("topic", t);
    if (p.all ?? !mineOnly) u.set("all", "1");
    if (postId) u.set("q", postId);
    return `/unstuck/owners${u.size ? `?${u}` : ""}`;
  };

  return (
    <div className="zip">
      <div className="wrap guwrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="pagehead row">
          <div className="stack">
            <Crumbs items={[["Get unstuck", "/unstuck"], ["Talk to an owner"]]} />
            <h1>Talk to an owner like you</h1>
            <p className="muted">Owners who have already solved what you&rsquo;re facing. Free calls on their own meeting link, times in Toronto time (ET).</p>
          </div>
          <div className="gubar">
            <Link className="btn ghost sm" href="/unstuck/calls">My calls</Link>
            <Link className="btn ghost sm" href="/smb-advisor">Experts instead</Link>
          </div>
        </div>
        <nav className="chips" aria-label="Topics">
          <Link className="chip" aria-pressed={!topic} href={href({ topic: null })}>All topics</Link>
          {TOPICS.map((t) => <Link key={t.key} className="chip" aria-pressed={topic === t.key} href={href({ topic: t.key })}>{t.label}</Link>)}
        </nav>
        {industry && (
          <nav className="chips" aria-label="Industry">
            <Link className="chip" aria-pressed={mineOnly} href={href({ all: false })}>{industry} (yours)</Link>
            <Link className="chip" aria-pressed={!mineOnly} href={href({ all: true })}>Any industry</Link>
          </nav>
        )}
        <p className="small muted">{peers.length === 1 ? "1 owner" : `${peers.length} owners`}{mineOnly ? ` in ${industry}` : ""}{topic ? ` who can help with ${topicLabel(topic)}` : ""}</p>
        {peers.length ? (
          <div className="gupeers">
            {peers.map(({ p, slots }) => (
              <article key={p.id} className="gupeer">
                <div className="who">
                  <ZipAv name={p.name} src={p.avatar} size="s" />
                  <div><Link href={`/members/${p.id}`}><b>{p.name}</b></Link><br /><span className="small muted">{[p.headline, p.location].filter(Boolean).join(" · ")}</span></div>
                  {industry && p.industry === industry && <span className="gutag">Same industry</span>}
                </div>
                {p.pitch && <q>{p.pitch}</q>}
                {p.been && <div><span className="small muted">Has been through</span><div className="guchips">{p.been.split(",").map((b) => b.trim()).filter(Boolean).slice(0, 5).map((b) => <span key={b}>{b}</span>)}</div></div>}
                <div className="guchips">{p.topics.map((t) => <span key={t} className="gutag">{topicLabel(t)}</span>)}</div>
                <BookPeer peer={{ id: p.id, name: p.name, len: p.len }} slots={slots} postId={postId} />
              </article>
            ))}
          </div>
        ) : (
          <div className="gulist guempty">
            <p><b>No owners {mineOnly ? `in ${industry} ` : ""}are taking calls{topic ? ` on ${topicLabel(topic)}` : ""} yet.</b></p>
            <p>{mineOnly ? <Link href={href({ all: true })}>Look in every industry</Link> : <Link href="/unstuck/forum">Ask the forum instead</Link>}, or <Link href="/unstuck/offer">offer calls yourself</Link>.</p>
          </div>
        )}
      </div>
    </div>
  );
}
