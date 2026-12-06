"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applySpotlight, nominateMember, spotlightPrefill } from "@/app/(hub)/ready-actions";
import { uploadImage } from "@/lib/upload";
import { useReady } from "./provider";

const ANGLES = ["Founder story", "Business win", "Innovation", "Community impact", "New launch"];
const CTAS = ["Visit website", "Book a consultation", "Connect on SMB Circle"];
const SUPPORT = ["Customers", "Suppliers", "Funding", "Partnerships", "Employees", "Referrals", "Media exposure"];

/**
 * The Spotlight application. Update 66 (review item 6): pick the business and a story angle, say why now, add up to 3
 * photos, a call to action and the support you want; "Fill from my profile" drafts the first answer. The consent tick
 * box stays exactly as it was.
 */
export function SpotlightForm({ businesses = [] }: { businesses?: string[] }) {
  const router = useRouter();
  const r = useReady();
  const [q, setQ] = useState({ q1: "", q2: "", q3: "", ok: false, business: businesses[0] ?? "", angle: "Founder story", whyNow: "", cta: "Visit website", support: [] as string[], media: [] as string[], more: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const say = (m: string) => (r ? r.toast(m) : setErr(m));
  const send = () => {
    setErr("");
    if (!q.q1.trim() || !q.q2.trim()) return say("Answer the first two questions");
    if (!q.ok) return say("Tick the box so CanadianSME can feature you");
    start(async () => {
      const res = await applySpotlight(q);
      if (res.error) return say(res.error);
      r?.toast("Application sent");
      router.refresh();
    });
  };
  const chip = (on: boolean) => `chip${on ? " on" : ""}`;
  return (
    <div className="card pcspot">
      <div className="row" style={{ flexWrap: "wrap" }}>
        <h2 className="grow">Tell the editors about your business</h2>
        <button type="button" className="btn sm ghost" disabled={pending} onClick={() => start(async () => {
          const p = await spotlightPrefill();
          if ("error" in p) return say(p.error);
          setQ((x) => ({ ...x, q1: x.q1 || p.q1, business: x.business || p.business }));
        })}>Fill from my profile</button>
      </div>
      <p className="muted small">Short answers are fine. Check and edit everything before you send. Editors may contact you for more.</p>
      <div className="row2">
        <label htmlFor="sp-biz">Business to feature
          {businesses.length > 1 ? (
            <select className="field" id="sp-biz" value={q.business} onChange={(e) => setQ({ ...q, business: e.target.value })}>{businesses.map((b) => <option key={b}>{b}</option>)}</select>
          ) : (
            <input className="field" id="sp-biz" value={q.business} maxLength={120} onChange={(e) => setQ({ ...q, business: e.target.value })} />
          )}
        </label>
        <label htmlFor="sp-cta">Call to action
          <select className="field" id="sp-cta" value={q.cta} onChange={(e) => setQ({ ...q, cta: e.target.value })}>{CTAS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="lbl">Story angle</span>
        <div className="chips" role="radiogroup" aria-label="Story angle">{ANGLES.map((a) => <button key={a} type="button" role="radio" aria-checked={q.angle === a} className={chip(q.angle === a)} onClick={() => setQ({ ...q, angle: a })}>{a}</button>)}</div>
      </div>
      <label htmlFor="sp1">What does your business do, and who for?<textarea className="field" id="sp1" rows={3} maxLength={1500} value={q.q1} onChange={(e) => setQ({ ...q, q1: e.target.value })} /></label>
      <label htmlFor="sp2">One win or lesson other owners could learn from<textarea className="field" id="sp2" rows={3} maxLength={1500} value={q.q2} onChange={(e) => setQ({ ...q, q2: e.target.value })} /></label>
      <label htmlFor="sp-why">Why now?<textarea className="field" id="sp-why" rows={2} maxLength={600} value={q.whyNow} onChange={(e) => setQ({ ...q, whyNow: e.target.value })} placeholder="For example: we just launched, won an award or opened a second location" /></label>
      <label htmlFor="sp3">What would you like readers to know or do?<textarea className="field" id="sp3" rows={2} maxLength={1500} value={q.q3} onChange={(e) => setQ({ ...q, q3: e.target.value })} /></label>
      <div className="stack" style={{ gap: 6 }}>
        <span className="lbl">What support are you looking for?</span>
        <div className="chips">{SUPPORT.map((s) => <button key={s} type="button" aria-pressed={q.support.includes(s)} className={chip(q.support.includes(s))} onClick={() => setQ({ ...q, support: q.support.includes(s) ? q.support.filter((x) => x !== s) : [...q.support, s] })}>{s}</button>)}</div>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="lbl">Photos (up to 3)</span>
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {q.media.map((u) => (
            <span key={u} className="spimg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" />
              <button type="button" className="xbtn" aria-label="Remove photo" onClick={() => setQ({ ...q, media: q.media.filter((x) => x !== u) })}>×</button>
            </span>
          ))}
          {q.media.length < 3 && (
            <label className="btn sm ghost" style={{ cursor: "pointer" }}>
              <input type="file" accept="image/*" hidden disabled={busy} onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBusy(true);
                try { const u = await uploadImage(f, "post"); setQ((x) => ({ ...x, media: [...x.media, u].slice(0, 3) })); } catch { say("We couldn’t upload that photo. Try another."); } finally { setBusy(false); }
              }} />
              {busy ? "Uploading…" : "+ Add a photo"}
            </label>
          )}
        </div>
      </div>
      <label className="pcsw"><input type="checkbox" checked={q.more} onChange={(e) => setQ({ ...q, more: e.target.checked })} /> Also consider me for the podcast, the homepage, events and future editorial features.</label>
      <label className="pcsw"><input type="checkbox" id="sp-ok" checked={q.ok} onChange={(e) => setQ({ ...q, ok: e.target.checked })} /> CanadianSME can use my photo, business name and these answers in the magazine, newsletter and on social media.</label>
      {err && <p role="alert" className="small" style={{ color: "#B42318" }}>{err}</p>}
      <button type="button" className="btn" disabled={pending || busy} onClick={send} style={{ alignSelf: "flex-start" }}>Apply for the Spotlight</button>
    </div>
  );
}

/** Update 66 (review item 6): the application's progress: Submitted, In review, Selected, Published. */
export function SpotlightStatus({ status }: { status: "received" | "chosen" | "published" }) {
  const steps: [string, boolean][] = [["Submitted", true], ["In review", true], ["Selected", status !== "received"], ["Published", status === "published"]];
  return (
    <ol className="spsteps" aria-label="Your application">
      {steps.map(([l, done], i) => <li key={l} className={done ? "done" : ""}><span>{i + 1}</span>{l}</li>)}
    </ol>
  );
}

/** Nominate another member: pick from your connections and say why. */
export function NominateForm({ people }: { people: { id: string; name: string }[] }) {
  const [who, setWho] = useState(people[0]?.id ?? "");
  const [why, setWhy] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  if (!people.length) return <p className="muted small">Connect with other members to nominate them.</p>;
  return (
    <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await nominateMember(who, why); setMsg(r.error ?? "Thanks. The editors will take a look."); if (!r.error) setWhy(""); }); }}>
      <label className="small" htmlFor="nom-who">Member<select id="nom-who" className="field" value={who} onChange={(e) => setWho(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="small" htmlFor="nom-why">Why should they be featured?<textarea id="nom-why" className="field" rows={2} maxLength={600} value={why} onChange={(e) => setWhy(e.target.value)} /></label>
      <button type="submit" className="btn sm ghost" disabled={pending} style={{ alignSelf: "flex-start" }}>Nominate</button>
      {msg && <p className="small" role="status">{msg}</p>}
    </form>
  );
}
