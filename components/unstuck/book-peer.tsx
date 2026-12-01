"use client";

import Link from "next/link";
import { useState } from "react";
import { bookPeer } from "@/app/(hub)/unstuck-actions";
import { slotLabel } from "@/lib/unstuck";

/** Update 77: an owner card's open times and the booking window. */
export function BookPeer({ peer, slots, postId }: { peer: { id: string; name: string; len: number }; slots: string[]; postId: string | null }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(slots[0] ?? "");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const days = [...new Set(slots.map((s) => slotLabel(s).split(" · ")[0]))].slice(0, 7);
  const [day, setDay] = useState(days[0] ?? "");
  const first = peer.name.split(" ")[0] || peer.name;

  if (!slots.length) return <div className="guslots"><span className="small muted">No open times in the next 2 weeks.</span></div>;
  const start = (s: string) => { setPick(s); setDay(slotLabel(s).split(" · ")[0]); setErr(""); setDone(false); setOpen(true); };
  const book = async () => {
    setErr("");
    if (!topic.trim()) return setErr("Write a line about what you want to talk about.");
    setBusy(true);
    const r = await bookPeer(peer.id, pick, topic, postId).catch(() => ({ error: "That didn’t work. Check your connection and try again." }));
    setBusy(false);
    if (r.error) return setErr(r.error);
    setDone(true);
  };

  return (
    <div className="guslots">
      {slots.slice(0, 3).map((s) => <button key={s} type="button" className="guslot" onClick={() => start(s)}>{slotLabel(s)}</button>)}
      <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => start(slots[0])}>Book {peer.len} min</button>
      {open && (
        <div className="overlay" onClick={() => setOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby={`gub-${peer.id}`} style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <h2 id={`gub-${peer.id}`}>{done ? "Booked" : `Talk to ${peer.name}`}</h2>
            {done ? (
              <>
                <p>{slotLabel(pick)} ET, {peer.len} minutes. {first} has your note and has been told.</p>
                <p className="small muted">The meeting link is in My calls. Can&rsquo;t make it? Cancel there so someone else can take the time.</p>
                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                  <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Close</button>
                  <Link className="btn" href="/unstuck/calls">Go to My calls</Link>
                </div>
              </>
            ) : (
              <>
                <p className="small muted">{peer.len} minutes · free · times in Toronto time (ET)</p>
                <div className="chips" role="group" aria-label="Day">
                  {days.map((d) => <button key={d} type="button" className="chip" aria-pressed={d === day} onClick={() => { setDay(d); setPick(slots.find((s) => slotLabel(s).startsWith(d)) ?? pick); }}>{d}</button>)}
                </div>
                <div className="guchips" role="group" aria-label="Time">
                  {slots.filter((s) => slotLabel(s).startsWith(day)).map((s) => (
                    <button key={s} type="button" className="guslot" aria-pressed={s === pick} onClick={() => setPick(s)}>{slotLabel(s, false)}</button>
                  ))}
                </div>
                <label>What do you want to cover?
                  <textarea className="field" rows={3} style={{ padding: 12, borderRadius: 12 }} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={600} placeholder="One or two lines, with any numbers that matter" />
                </label>
                <p className="small muted">Owner calls are for sharing experience, not professional advice. No selling on the call.</p>
                {err && <p role="alert" className="small" style={{ color: "#B3191B" }}>{err}</p>}
                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                  <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
                  <button type="button" className="btn" disabled={busy || !pick} onClick={book}>{busy ? "Booking…" : `Book ${slotLabel(pick)}`}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
