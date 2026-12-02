"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapleLeaf, MapleTag } from "@/components/maple/leaf";
import { getWantToMeet, saveWantToMeet } from "@/app/(hub)/matching-actions";
import { MEET_PURPOSES, meetText, readMeet, type MeetAnswers } from "@/lib/meet-text";

/**
 * Round 3 (item 2): Maple asks who the member wants to meet in a short window, right where they are, instead of
 * sending them into the long Edit profile form. Saving keeps them on the same page and says what changes.
 */
export function MeetModal({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const router = useRouter();
  const [a, setA] = useState<MeetAnswers>({ who: "", industry: "", where: "", purpose: "" });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getWantToMeet().then((t) => { if (t) setA(readMeet(t)); }).catch(() => {}).finally(() => { setLoaded(true); setTimeout(() => first.current?.focus(), 0); });
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  const text = meetText(a);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a.who.trim().length < 3) return setErr("Say who you’d like to meet, for example “marketing directors”.");
    setBusy(true);
    const r = await saveWantToMeet(text).catch(() => ({ error: "Could not save. Try again." }));
    setBusy(false);
    if ("error" in r && r.error) return setErr(r.error);
    setErr("");
    setDone(true);
    onSaved?.();
    router.refresh();
  };

  const root = typeof document !== "undefined" ? (document.querySelector(".zip") as HTMLElement | null) ?? document.body : null;
  if (!root) return null;
  const set = (k: keyof MeetAnswers) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setA((v) => ({ ...v, [k]: e.target.value }));

  return createPortal(
    <div className="overlay" onClick={onClose}>
      <div className="modal mtmodal" role="dialog" aria-modal="true" aria-labelledby="mtt" onClick={(e) => e.stopPropagation()}>
        <div className="mthd">
          <MapleLeaf size={28} />
          <span className="grow"><b>Maple</b> <MapleTag /></span>
          <button type="button" className="dx" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {done ? (
          <div className="mtdone" role="status">
            <h2 id="mtt">Done. Maple will now use this to improve your matches.</h2>
            <p className="mtsaid">“{text}”</p>
            <p className="small muted">You can change it any time here, in <Link href="/profile/edit#looking" onClick={onClose}>Edit profile</Link>, or by asking Maple.</p>
            <div className="mtbtns">
              <button type="button" className="btn" onClick={onClose}>Back to what I was doing</button>
              <Link className="btn ghost" href="/matches" onClick={onClose}>See my AI Matches</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={save} className="mtform">
            <h2 id="mtt">Who do you want to meet?</h2>
            <p className="mtgain">Maple uses this to suggest better-fit people, referrals and introductions.</p>
            <label>Who <span className="req">(required)</span>
              <input ref={first} className="field" value={a.who} onChange={set("who")} maxLength={90} placeholder="Marketing directors, café owners, a bookkeeper…" disabled={!loaded} />
            </label>
            <div className="mtrow">
              <label>Industry <span className="opt">(optional)</span>
                <input className="field" value={a.industry} onChange={set("industry")} maxLength={50} placeholder="Banking, food, tech…" disabled={!loaded} />
              </label>
              <label>Location <span className="opt">(optional)</span>
                <input className="field" value={a.where} onChange={set("where")} maxLength={50} placeholder="Toronto, Ontario, anywhere in Canada" disabled={!loaded} />
              </label>
            </div>
            <label>Why
              <select className="field" value={a.purpose} onChange={set("purpose")} disabled={!loaded}>
                <option value="">Choose one (optional)</option>
                {MEET_PURPOSES.map(([k, l]) => <option key={k} value={k}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>)}
              </select>
            </label>
            {text && <p className="mtprev small"><span className="muted">On your profile:</span> {text}</p>}
            {err && <p className="mterr" role="alert">{err}</p>}
            <div className="mtbtns">
              <button type="submit" className="btn" disabled={busy || !loaded}>{busy ? "Saving…" : "Save"}</button>
              <button type="button" className="btn ghost" onClick={onClose}>Not now</button>
            </div>
          </form>
        )}
      </div>
    </div>,
    root,
  );
}
