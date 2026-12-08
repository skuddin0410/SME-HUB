"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { pickBusinessOfDay, removeBusinessOfDay } from "@/app/(hub)/botd-actions";

type Row = { day: string; company_id: string; slug: string; name: string; auto: boolean };
type Cand = { id: string; name: string; headline: string; last: string | null };

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The team's list for Business of the Day (Update 72): pick a business for a date; days with no pick are chosen automatically. */
export function BotdTeam({ today, rows, candidates }: { today: string; rows: Row[]; candidates: Cand[] }) {
  const router = useRouter();
  const [day, setDay] = useState(today);
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  const shown = candidates.filter((c) => !q.trim() || `${c.name} ${c.headline}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50);
  const upcoming = rows.filter((r) => r.day >= today);
  const past = rows.filter((r) => r.day < today).reverse(); // newest first
  const pick = () => start(async () => {
    const r = await pickBusinessOfDay(day, who);
    setMsg(r.ok ? { ok: `Saved. ${candidates.find((c) => c.id === who)?.name ?? "The business"} is the Business of the Day on ${fmt(day)}.` } : { error: r.error });
    if (r.ok) router.refresh();
  });
  const remove = (d: string) => start(async () => {
    const r = await removeBusinessOfDay(d);
    setMsg(r.ok ? { ok: `Removed. ${fmt(d)} will get an automatic business.` } : { error: r.error });
    if (r.ok) router.refresh();
  });
  return (
    <div className="setgrid">
      <div className="card">
        <h2>Pick a business</h2>
        <p className="small muted">Only published businesses with a logo, a short description, a category and a city are listed. A day with no pick gets one automatically: not featured in the last 90 days, not owned by that day’s Entrepreneur of the Day, and businesses with a cover photo, reviews and a paid owner first.</p>
        <label className="small" style={{ fontWeight: 600 }} htmlFor="botdday">Date</label>
        <input id="botdday" className="field" type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} />
        <label className="small" style={{ fontWeight: 600 }} htmlFor="botdq">Find a business</label>
        <input id="botdq" className="field" type="search" placeholder="Business name, category or city" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="stack" role="radiogroup" aria-label="Business" style={{ gap: 4, maxHeight: 320, overflow: "auto" }}>
          {shown.map((c) => (
            <label key={c.id} className="row small" style={{ gap: 8, alignItems: "flex-start" }}>
              <input type="radio" name="botdwho" value={c.id} checked={who === c.id} onChange={() => setWho(c.id)} />
              <span className="stack" style={{ gap: 0 }}>
                <b>{c.name}</b>
                <span className="muted">{c.headline}{c.last ? ` · last featured ${fmt(c.last)}` : ""}</span>
              </span>
            </label>
          ))}
          {!shown.length && <p className="small muted">No ready businesses match.</p>}
        </div>
        <button type="button" className="btn" style={{ alignSelf: "flex-start" }} disabled={pending || !who || !day} onClick={pick}>Save pick</button>
        {(msg.error || msg.ok) && <p className="small" role={msg.error ? "alert" : "status"}>{msg.error || msg.ok}</p>}
      </div>
      <div className="card">
        <h2>Coming up</h2>
        {upcoming.length ? (
          <div className="list">
            {upcoming.map((r) => (
              <div key={r.day} className="row" style={{ flexWrap: "wrap" }}>
                <span className="grow"><b>{fmt(r.day)}</b>{r.day === today ? " (today)" : ""}: <Link href={`/businesses/${r.slug}`}>{r.name}</Link> <span className="muted small">{r.auto ? "· chosen automatically" : "· picked by the team"}</span></span>
                <button type="button" className="btn sm ghost" disabled={pending} onClick={() => remove(r.day)} aria-label={`Remove the pick for ${fmt(r.day)}`}>Remove</button>
              </div>
            ))}
          </div>
        ) : <p className="small muted">No picks yet. Today’s business is chosen automatically when the first person opens SMB Circle.</p>}
        <h2 style={{ marginTop: 12 }}>Last 90 days</h2>
        {past.length ? (
          <div className="list">
            {past.map((r) => <div key={r.day} className="small"><b>{fmt(r.day)}</b>: <Link href={`/businesses/${r.slug}`}>{r.name}</Link> <span className="muted">{r.auto ? "· automatic" : "· team pick"}</span></div>)}
          </div>
        ) : <p className="small muted">Nobody featured yet.</p>}
      </div>
    </div>
  );
}
