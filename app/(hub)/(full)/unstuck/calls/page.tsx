import Link from "next/link";
import { requireUser } from "@/lib/hub";
import { slotLabel, type PeerCall } from "@/lib/unstuck";
import { ZipAv } from "@/components/zip/bits";
import { CancelCall } from "@/components/unstuck/cancel-call";
import { Crumbs } from "@/components/zip/crumbs";

export const metadata = { title: "My owner calls · Get unstuck", robots: { index: false } };

/** Update 77: the member's owner calls, ones they booked and ones booked with them. */
export default async function CallsPage() {
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("my_peer_calls");
  const calls = ((data ?? []) as PeerCall[]);
  const now = Date.now();
  const upcoming = calls.filter((c) => c.status === "booked" && new Date(c.startsAt).getTime() + c.minutes * 60_000 > now).reverse();
  const past = calls.filter((c) => !upcoming.includes(c)).slice(0, 20);

  const row = (c: PeerCall, live: boolean) => (
    <li key={c.id} className="guq" style={{ cursor: "default" }}>
      <ZipAv name={c.other.name} src={c.other.avatar} size="s" />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="t">{slotLabel(c.startsAt)} ET · {c.minutes} min</span>
        <span className="gumeta">
          <span>{c.mine ? "Booked with you by" : "With"} <Link href={`/members/${c.other.id}`}>{c.other.name}</Link></span>
          {c.status === "cancelled" && <span className="gutag">Cancelled</span>}
          {c.postId && <Link href={`/posts/${c.postId}`}>The question</Link>}
        </span>
        <span className="small" style={{ display: "block", marginTop: 6 }}>{c.topic}</span>
      </span>
      {live && (
        <span style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
          {c.link && <a className="btn sm" href={c.link} target="_blank" rel="noopener noreferrer">Join the call</a>}
          <CancelCall id={c.id} />
        </span>
      )}
    </li>
  );

  return (
    <div className="zip">
      <div className="wrap guwrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="pagehead row">
          <div className="stack">
            <Crumbs items={[["Get unstuck", "/unstuck"], ["Talk to an owner", "/unstuck/owners"], ["My calls"]]} />
            <h1>My owner calls</h1>
            <p className="muted">Calls you booked, and calls members booked with you. Times in Toronto time (ET).</p>
          </div>
          <Link className="btn ghost sm" href="/unstuck/offer">Offer calls</Link>
        </div>
        <section aria-labelledby="gucu" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 id="gucu" className="gush">Coming up</h2>
          {upcoming.length ? <ul className="gulist">{upcoming.map((c) => row(c, true))}</ul> : (
            <div className="gulist guempty">No calls coming up. <Link href="/unstuck/owners">Find an owner to talk to</Link>.</div>
          )}
        </section>
        {past.length > 0 && (
          <section aria-labelledby="gucp" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 id="gucp" className="gush">Earlier and cancelled</h2>
            <ul className="gulist">{past.map((c) => row(c, false))}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
