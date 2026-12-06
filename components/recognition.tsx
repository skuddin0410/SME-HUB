"use client";

import { useState, useTransition } from "react";
import { setHideRanking, toggleCommentLike } from "@/app/(hub)/recognition-actions";

/** "Hide my ranking" switch: shared by My rewards and the leaderboard. */
export function HideRankingSwitch({ hidden }: { hidden: boolean }) {
  const [on, setOn] = useState(hidden);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <label className="rechide">
      <input type="checkbox" checked={on} disabled={busy} onChange={(e) => {
        const v = e.target.checked; setOn(v); setErr("");
        start(async () => { const r = await setHideRanking(v); if (r.error) { setOn(!v); setErr(r.error); } });
      }} />
      <span>Hide my ranking from Top Contributors <span className="muted small">(you keep your points and level)</span></span>
      {err && <span className="small" role="alert" style={{ color: "var(--brand-ink)" }}>{err}</span>}
    </label>
  );
}

/** Small level pill next to an author's name: "L3 Contributor". */
export function LevelPill({ level, name }: { level?: number; name?: string }) {
  if (!level || !name) return null;
  return <span className="reclvpill" title={`Level ${level}: ${name}`}><b>L{level}</b> {name}</span>;
}

/** Like button on someone else's comment. The first like from each member gives the author a point. */
export function CommentLike({ id, likes, liked }: { id: string; likes: number; liked: boolean }) {
  const [state, setState] = useState({ likes, liked });
  const [busy, start] = useTransition();
  return (
    <button type="button" className="clike" aria-pressed={state.liked} disabled={busy} onClick={() => {
      const before = state;
      const next = { liked: !before.liked, likes: before.likes + (before.liked ? -1 : 1) };
      setState(next);
      start(async () => {
        const r = await toggleCommentLike(id, before.liked);
        if (r.error) setState(before);
      });
    }}>
      {state.liked ? "Liked" : "Like"}{state.likes > 0 ? ` · ${state.likes}` : ""}
    </button>
  );
}
