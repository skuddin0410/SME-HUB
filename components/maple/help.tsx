"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ZipAv } from "@/components/zip/bits";
import { Ic } from "@/components/zip/ic";
import { toast } from "@/components/toast";
import { humanToken } from "@/components/safety/human-token";
import { MapleLeaf } from "@/components/maple/leaf";
import { helpIntro, helpRequestDraft, humanHelp, myHelpRequests, postHelpRequest, rateMatch, sendHelpMessage, type HelpDraft, type HelpPerson, type MyRequest } from "@/app/(hub)/maple-help-actions";
import { TOPICS } from "@/lib/unstuck";

/**
 * Update 83 (feedback round 4): what Maple offers after an answer.
 *  - Ask the community (public, one to many): a structured request Maple fills in, shown as an editable preview.
 *  - Get human help (private, one to one): 3 to 5 matched members or Advisors, why each one, and a message to check.
 *  - Good match / Not a match on each suggested person.
 * Any part of Maple opens these with openMapleHelp(); <MapleHelpHost /> draws the window.
 */
type Open = { kind: "community" | "human"; q: string } | null;
const EVENT = "maple:help";
export const openMapleHelp = (kind: "community" | "human", q: string) => window.dispatchEvent(new CustomEvent<Open>(EVENT, { detail: { kind, q } }));

export function MapleHelpHost() {
  const [open, setOpen] = useState<Open>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const on = (e: Event) => setOpen((e as CustomEvent<Open>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  if (!mounted || !open) return null;
  return createPortal(
    <div className="zip" style={{ display: "contents" }}>
      <div className="overlay mlhelp-ov" onClick={() => setOpen(null)}>
        <div className="modal mlhelp" role="dialog" aria-modal="true" aria-labelledby="mlh-t" onClick={(e) => e.stopPropagation()}>
          {open.kind === "community" ? <Community q={open.q} close={() => setOpen(null)} /> : <Human q={open.q} close={() => setOpen(null)} swap={() => setOpen({ kind: "community", q: open.q })} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const TIMES: [string, string][] = [["", "Choose"], ["asap", "As soon as possible"], ["week", "This week"], ["month", "This month"], ["flexible", "I’m flexible"]];

function Community({ q, close }: { q: string; close: () => void }) {
  const [d, setD] = useState<HelpDraft | null>(null);
  const [step, setStep] = useState<"edit" | "preview" | "done">("edit");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const [res, setRes] = useState<{ postId?: string; notified?: number; held?: boolean } | null>(null);
  useEffect(() => {
    helpRequestDraft(q).then((r) => (r.draft ? setD({ ...r.draft, need: r.draft.question }) : setErr(r.error ?? "Couldn’t start the request.")));
  }, [q]);
  const set = (k: keyof HelpDraft, v: string) => setD((x) => (x ? { ...x, [k]: v } : x));
  const publish = () =>
    start(async () => {
      if (!d) return;
      setErr("");
      const r = await postHelpRequest(d, await humanToken());
      if (r.error) return setErr(r.error);
      setRes(r);
      setStep("done");
      toast("Your request is posted", "ok");
    });
  const topic = TOPICS.find((t) => t.key === d?.topic)?.label;
  const when = TIMES.find((t) => t[0] === d?.timing && t[0])?.[1];
  return (
    <>
      <div className="mlhhead">
        <MapleLeaf size={40} mood={step === "done" ? "success" : "matching"} />
        <div>
          <h2 id="mlh-t">{step === "done" ? "Your request is posted" : "Ask the community"}</h2>
          <p className="small muted">{step === "done" ? "Members can reply on the post. Replies also show here in Maple." : "Public: every member can see it and reply. Maple filled it in from your question; change anything."}</p>
        </div>
      </div>
      {!d && !err && <p className="small muted" role="status">Getting your request ready…</p>}
      {err && <p className="small mlherr" role="alert">{err}</p>}
      {d && step === "edit" && (
        <form className="mlhform" onSubmit={(e) => { e.preventDefault(); if (d.title.trim().length < 6) return setErr("Add a short title that says what you need."); setErr(""); setStep("preview"); }}>
          <label><span>Title</span><input className="field" maxLength={120} value={d.title} onChange={(e) => set("title", e.target.value)} required /></label>
          <label><span>What help do you need?</span><textarea className="field" rows={4} maxLength={1500} value={d.need} onChange={(e) => set("need", e.target.value)} placeholder="Be specific: what you’ve tried, your budget, what a good result looks like" /></label>
          <div className="mlhrow">
            <label><span>Where</span><input className="field" maxLength={100} value={d.place} onChange={(e) => set("place", e.target.value)} placeholder="City, province or online" /></label>
            <label><span>When</span><select className="field" value={d.timing} onChange={(e) => set("timing", e.target.value)}>{TIMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
          <label><span>Topic</span>
            <select className="field" value={d.topic} onChange={(e) => set("topic", e.target.value)}>
              <option value="">Choose a topic</option>
              {TOPICS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <small className="muted">Members whose expertise matches get a note about your request.</small>
          </label>
          <div className="row" style={{ gap: 10 }}><button type="submit" className="btn">Preview</button><button type="button" className="btn ghost" onClick={close}>Cancel</button></div>
        </form>
      )}
      {d && step === "preview" && (
        <>
          <div className="mlhprev" aria-label="Preview of your post">
            <span className="tag question">Question</span>{topic && <span className="tag">{topic}</span>}<span className="mlhst open">Open</span>
            <h3>{d.title}</h3>
            <p style={{ whiteSpace: "pre-wrap" }}>{d.need || d.question}</p>
            {(d.place || when) && <p className="small muted">{[d.place && `📍 ${d.place}`, when && `🕒 ${when}`].filter(Boolean).join("   ")}</p>}
          </div>
          <div className="row" style={{ gap: 10 }}>
            <button type="button" className="btn" disabled={busy} onClick={publish}>{busy ? "Posting…" : "Post to the community"}</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => setStep("edit")}>Edit</button>
          </div>
        </>
      )}
      {step === "done" && res && (
        <>
          <p>{res.held ? "Thanks. The SMB Circle team checks first posts before they show; we’ll tell you when it’s live." : res.notified ? `We told ${res.notified} member${res.notified === 1 ? "" : "s"} whose expertise matches.` : "Members who follow this topic will see it in the feed."}</p>
          <div className="row" style={{ gap: 10 }}>
            {res.postId && <Link className="btn" href={`/posts/${res.postId}`} onClick={close}>See your post</Link>}
            <button type="button" className="btn ghost" onClick={close}>Back to Maple</button>
          </div>
        </>
      )}
    </>
  );
}

function Human({ q, close, swap }: { q: string; close: () => void; swap: () => void }) {
  const [people, setPeople] = useState<HelpPerson[] | null>(null);
  const [left, setLeft] = useState(5);
  const [err, setErr] = useState("");
  const [open, setOpenP] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  useEffect(() => {
    humanHelp(q).then((r) => {
      if (r.error) return setErr(r.error);
      setPeople(r.people ?? []);
      setLeft(r.left ?? 5);
      setDrafts(Object.fromEntries((r.people ?? []).map((p) => [p.id, p.draft])));
    });
  }, [q]);
  const send = (p: HelpPerson) =>
    start(async () => {
      const r = await sendHelpMessage(p.id, drafts[p.id] ?? "");
      if (r.error) return toast(r.error, "error");
      setSent((s) => ({ ...s, [p.id]: "Message sent" }));
      setLeft((n) => Math.max(0, n - 1));
      setOpenP(null);
      toast(`Message sent to ${p.name}`, "ok");
    });
  const intro = (p: HelpPerson) =>
    start(async () => {
      if (!p.via) return;
      const r = await helpIntro(p.via.id, p.id, drafts[p.id] ?? "");
      if (r.error) return toast(r.error, "error");
      setSent((s) => ({ ...s, [p.id]: `Introduction requested through ${p.via!.name}` }));
      setOpenP(null);
      toast("Introduction requested", "ok");
    });
  return (
    <>
      <div className="mlhhead">
        <MapleLeaf size={40} mood="handoff" />
        <div>
          <h2 id="mlh-t">Get human help</h2>
          <p className="small muted">Private, one to one. Members and SMB Circle Advisors who match your question. Nothing is sent until you check the message.</p>
        </div>
      </div>
      {!people && !err && <p className="small muted" role="status">Finding the right people…</p>}
      {err && <p className="small mlherr" role="alert">{err}</p>}
      {people && !people.length && (
        <div className="mlhempty">
          <p>I couldn’t find a member who lists this yet. Ask the community instead and I’ll point it to people who can help.</p>
          <button type="button" className="btn" onClick={swap}>Ask the community</button>
        </div>
      )}
      {people && people.length > 0 && (
        <>
          <ul className="mlhlist">
            {people.map((p) => (
              <li key={p.id} className="mlhp">
                <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
                  <ZipAv name={p.name} src={p.avatar} size="s" />
                  <div className="stack grow" style={{ gap: 2, minWidth: 0 }}>
                    <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      <Link className="namebtn" href={`/members/${p.id}`}><b>{p.name}</b></Link>
                      {p.advisor && <span className="mltag adv">SMB Circle Advisor</span>}
                    </span>
                    <small className="muted">{p.sub}</small>
                    {p.why && <small className="mlwhy"><b>Why this person:</b> {p.why}</small>}
                  </div>
                </div>
                {sent[p.id] ? (
                  <p className="small mlhsent"><Ic n="check" s={13} />{sent[p.id]}</p>
                ) : open === p.id ? (
                  <div className="mlhmsg">
                    <label className="small" htmlFor={`mlhd-${p.id}`}>Maple drafted this. Check it and change anything before sending.</label>
                    <textarea id={`mlhd-${p.id}`} className="field" rows={5} maxLength={1500} value={drafts[p.id] ?? ""} onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))} />
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      {p.connected ? (
                        <button type="button" className="btn sm" disabled={busy || left < 1} onClick={() => send(p)}>Send message</button>
                      ) : p.via ? (
                        <button type="button" className="btn sm" disabled={busy} onClick={() => intro(p)}>Ask {p.via.name} to introduce you</button>
                      ) : (
                        <button type="button" className="btn sm" disabled={busy || left < 1} onClick={() => send(p)}>Send message</button>
                      )}
                      <button type="button" className="btn sm ghost" onClick={() => setOpenP(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="row mlhacts" style={{ gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="btn sm" onClick={() => setOpenP(p.id)}>{p.connected ? "Message" : p.via ? "Request a warm introduction" : "Message"}</button>
                    {p.connected && p.via && <button type="button" className="btn sm ghost" onClick={() => setOpenP(p.id)}>Request a warm introduction</button>}
                    {p.advisor && <Link className="btn sm ghost" href={`/members/${p.id}#consult`} onClick={close}>Book a consultation</Link>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="small muted mlhfoot"><Ic n="shield" s={13} />To protect members, you can start {left} more private conversation{left === 1 ? "" : "s"} from Maple today. People only get messages they allow in their settings.</p>
        </>
      )}
    </>
  );
}

/** "Good match" / "Not a match" under each person Maple suggested. */
export function MatchFeedback({ personId, q }: { personId: string; q: string }) {
  const [v, setV] = useState<boolean | null>(null);
  const rate = (good: boolean) => {
    const next = v === good ? null : good;
    setV(next);
    rateMatch(personId, q, next).then((r) => {
      if (r.error) { setV(v); toast(r.error, "error"); }
      else if (next !== null) toast(next ? "Thanks. Maple will suggest people like this." : "Thanks. Maple won’t suggest them for this again.", "ok");
    });
  };
  return (
    <span className="mlmfb" role="group" aria-label="Was this a good match?">
      <button type="button" className={`mlic${v === true ? " on" : ""}`} aria-pressed={v === true} onClick={() => rate(true)}><Ic n="mlup" s={12} />Good match</button>
      <button type="button" className={`mlic${v === false ? " on" : ""}`} aria-pressed={v === false} onClick={() => rate(false)}><Ic n="mldn" s={12} />Not a match</button>
    </span>
  );
}

const STATUS: Record<string, string> = { open: "Open", discussion: "In discussion", resolved: "Resolved" };

/** The member's community requests and their latest replies, shown back inside Maple. */
export function MyRequests() {
  const [list, setList] = useState<MyRequest[]>([]);
  useEffect(() => { myHelpRequests().then((r) => setList(r.list ?? [])); }, []);
  if (!list.length) return null;
  return (
    <section className="mlreqs" aria-label="Your community requests">
      <p className="mleye">Your community requests</p>
      {list.slice(0, 3).map((r) => (
        <Link key={r.post_id} href={`/posts/${r.post_id}`} className="mlreq">
          <span className="row" style={{ gap: 6, justifyContent: "space-between" }}>
            <b>{r.title}</b>
            <span className={`mlhst ${r.status}`}>{STATUS[r.status] ?? "Open"}</span>
          </span>
          <small className="muted">{r.replies ? `${r.replies} repl${r.replies === 1 ? "y" : "ies"}${r.last ? ` · ${r.last.name}: “${r.last.text}”` : ""}` : "No replies yet"}</small>
        </Link>
      ))}
    </section>
  );
}
