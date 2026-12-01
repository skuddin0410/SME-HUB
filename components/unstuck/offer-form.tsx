"use client";

import { useState } from "react";
import { savePeerOffer, type OfferInput } from "@/app/(hub)/unstuck-actions";
import { TOPICS } from "@/lib/unstuck";

const WEEK = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] as const;

/** Update 77: the "Offer owner calls" form. */
export function OfferForm({ initial }: { initial: OfferInput }) {
  const [o, setO] = useState<OfferInput>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string }>({});
  const set = (p: Partial<OfferInput>) => { setO((x) => ({ ...x, ...p })); setMsg({}); };
  const save = async () => {
    setBusy(true);
    setMsg(await savePeerOffer(o).catch(() => ({ error: "Could not save. Check your connection and try again." })));
    setBusy(false);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="card" style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <span style={{ flex: 1 }}><b>Show me in &ldquo;Talk to an owner&rdquo;</b><br /><span className="small muted">Turn off any time. Calls already booked stay booked.</span></span>
        <button type="button" className="sw" role="switch" aria-checked={o.active} onClick={() => set({ active: !o.active })}><i aria-hidden="true" /><span className="sr">Offer owner calls</span></button>
      </div>
      <div className="card">
        <h2>What can you help with?</h2>
        <div className="chips" role="group" aria-label="Topics">
          {TOPICS.map((t) => {
            const on = o.topics.includes(t.key);
            return <button key={t.key} type="button" className="chip" aria-pressed={on} onClick={() => set({ topics: on ? o.topics.filter((x) => x !== t.key) : [...o.topics, t.key] })}>{t.label}</button>;
          })}
        </div>
        <label className="small" style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>Things you&rsquo;ve been through <span className="muted" style={{ fontWeight: 400 }}>Short and specific, separated by commas. Shown on your card.</span>
          <input className="field" value={o.been} maxLength={160} onChange={(e) => set({ been: e.target.value })} placeholder="Pricing and margins, first 3 hires, a BDC loan" />
        </label>
        <label className="small" style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>One line for people deciding to book
          <input className="field" value={o.pitch} maxLength={160} onChange={(e) => set({ pitch: e.target.value })} placeholder="I nearly closed in year two over pricing. Happy to show what changed." />
        </label>
      </div>
      <div className="card">
        <h2>When you&rsquo;re free (Toronto time)</h2>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <label className="small" style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>Call length
            <select className="field" value={o.len} onChange={(e) => set({ len: Number(e.target.value) })}><option value={20}>20 minutes</option><option value={30}>30 minutes</option></select>
          </label>
          <label className="small" style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>Most calls a week
            <select className="field" value={o.perWeek} onChange={(e) => set({ perWeek: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="guhours">
            <thead><tr><th scope="col"><span className="sr">Part of day</span></th>{WEEK.map(([, l]) => <th key={l} scope="col">{l}</th>)}</tr></thead>
            <tbody>
              {([["am", "Morning 9 to 12"], ["pm", "Afternoon 1 to 5"]] as const).map(([half, label]) => (
                <tr key={half}>
                  <th scope="row">{label}</th>
                  {WEEK.map(([d, l]) => {
                    const on = !!o.hours[d]?.[half];
                    return <td key={d}><button type="button" aria-pressed={on} aria-label={`${l} ${label}`} onClick={() => set({ hours: { ...o.hours, [d]: { ...o.hours[d], [half]: !on } } })} /></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label className="small" style={{ display: "flex", flexDirection: "column", gap: 6, fontWeight: 600 }}>Your meeting link <span className="muted" style={{ fontWeight: 400 }}>Your personal Zoom, Google Meet or Teams link. Only the member who books sees it.</span>
          <input className="field" type="url" value={o.link} maxLength={300} onChange={(e) => set({ link: e.target.value })} placeholder="https://meet.google.com/abc-defg-hij" />
        </label>
      </div>
      <div className="card" role="region" aria-label="Save" style={{ position: "sticky", bottom: 12, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <span className="grow small" role="status">{msg.error ? <span style={{ color: "#B3191B" }}>{msg.error}</span> : msg.ok ? (o.active ? "Saved. Members can now book you." : "Saved. You're not shown to members.") : ""}</span>
        <button type="button" className="btn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}
