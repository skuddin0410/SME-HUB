"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPost } from "@/app/(hub)/actions";
import { similarQuestions, type Similar } from "@/app/(hub)/unstuck-actions";
import { humanToken } from "@/components/safety/human-token";
import { safetyPlain, showSafety } from "@/lib/safety/client";
import { toast } from "@/components/toast";
import { TOPICS, type TopicKey } from "@/lib/unstuck";

/**
 * Update 77: "Ask the forum". Posts through the same createPost as the feed composer, so every feed rule,
 * content safety check and the anonymous-question limits apply. Before posting, close questions are shown.
 */
export function AskBox({ topic, open: startOpen = false, initial = "" }: { topic: TopicKey | null; open?: boolean; initial?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [title, setTitle] = useState(initial);
  const [body, setBody] = useState("");
  const [tp, setTp] = useState<string>(topic ?? "");
  const [anon, setAnon] = useState(false);
  const [similar, setSimilar] = useState<Similar[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // the before-you-post check, once the member pauses typing
  useEffect(() => {
    if (!open || title.trim().length < 12) { setSimilar([]); return; }
    const t = setTimeout(() => { similarQuestions(`${title} ${body.slice(0, 200)}`).then(setSimilar).catch(() => setSimilar([])); }, 450);
    return () => clearTimeout(t);
  }, [open, title, body]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  const post = async () => {
    setErr("");
    if (!title.trim()) return setErr("Write your question in one line.");
    if (!tp) return setErr("Pick a topic.");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", "question");
      fd.set("visibility", "public");
      fd.set("title", title.trim().slice(0, 120));
      fd.set("body", (body.trim() || title.trim()).slice(0, 5000));
      fd.set("topic", tp);
      if (anon) fd.set("anonymous", "1");
      fd.set("human", await humanToken());
      const r = await createPost({}, fd);
      if (r.error) {
        if (!showSafety(r.error)) setErr(safetyPlain(r.error) ?? r.error);
        return;
      }
      setOpen(false);
      setTitle(""); setBody(""); setAnon(false);
      toast(r.held ? "Thanks. Your question is being checked and will appear soon." : "Question posted. Owners in this topic will see it.");
      router.refresh();
    } catch {
      setErr("Your question was not posted. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>Ask the forum</button>
      {open && (
        <div className="overlay" onClick={() => setOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="guaskt" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <h2 id="guaskt">Ask the forum</h2>
            <label>Your question in one line
              <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus placeholder="How should I price small catering orders so they make money?" />
            </label>
            {similar.length > 0 && (
              <div className="card" style={{ background: "var(--surface-2)" }} aria-live="polite">
                <p className="small"><b>Before you post: these look close</b></p>
                {similar.map((s) => (
                  <Link key={s.id} href={`/posts/${s.id}`} className="small" target="_blank" rel="noopener noreferrer">
                    {s.title} {s.answered ? <span className="guok">Answered</span> : <span className="muted">· {s.answers === 1 ? "1 answer" : `${s.answers} answers`}</span>}
                  </Link>
                ))}
              </div>
            )}
            <label>What have you tried? <span className="small muted" style={{ fontWeight: 400 }}>Numbers and context get better answers</span>
              <textarea className="field" rows={5} style={{ padding: 12, borderRadius: 12 }} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
            </label>
            <label>Topic
              <select className="field" value={tp} onChange={(e) => setTp(e.target.value)}>
                <option value="">Pick a topic</option>
                {TOPICS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </label>
            <label style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, fontWeight: 500 }}>
              <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2 }} />
              <span>Post without my name<br /><span className="small muted">Shows your province only. The SMB Circle team can still see who asked. Up to 3 a week.</span></span>
            </label>
            {err && <p role="alert" className="small" style={{ color: "#B3191B" }}>{err}</p>}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" className="btn" disabled={busy} onClick={post}>{busy ? "Posting…" : "Post question"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
