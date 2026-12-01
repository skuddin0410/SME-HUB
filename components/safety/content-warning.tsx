"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Ic } from "@/components/zip/ic";
import { warningLine, whyText } from "@/lib/content-safety/decide";

/**
 * Update 76: the warning window. Opens the moment something a member wrote or posted is stopped or removed for
 * breaking the community rules: live (Supabase Realtime) and, as a fallback, when they come back to the tab.
 * It stays until they press "I understand", so a warning is never missed.
 */
type Warning = { id: number; surface: string; source: string; outcome: "warning" | "final" | "suspended" | "blocked"; strike_no: number; excerpt: string; hit: string; strikes: number; active: number };

const WHAT: Record<string, string> = { post: "post", comment: "comment", message: "message", story: "story", blog: "blog post", review: "review" };

export function ContentWarningHost({ me }: { me: string | null }) {
  const [w, setW] = useState<Warning | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const db = useRef<ReturnType<typeof createClient> | null>(null);

  const check = useCallback(async () => {
    if (!me) return;
    db.current ??= createClient();
    const { data, error } = await db.current.rpc("cs_my_warning");
    if (!error && data) setW(data as Warning);
  }, [me]);

  useEffect(() => {
    if (!me) return;
    void check();
    db.current ??= createClient();
    const ch = db.current
      .channel(`cs-${me}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cs_violations", filter: `user_id=eq.${me}` }, () => void check())
      .subscribe();
    const back = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    // a save the database stopped says so in its error; look straight away rather than waiting for Realtime
    const onStop = () => window.setTimeout(() => void check(), 300);
    window.addEventListener("hub:safety-check", onStop);
    return () => {
      void db.current?.removeChannel(ch);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("hub:safety-check", onStop);
    };
  }, [me, check]);

  useEffect(() => {
    if (!w) return;
    const t = window.setTimeout(() => btn.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [w]);

  if (!w) return null;
  const ok = () => {
    const id = w.id;
    setW(null);
    void db.current?.rpc("cs_seen", { p_id: id });
  };
  const what = WHAT[w.surface] ?? "post";
  const removed = w.source.startsWith("ai") || w.source === "image_words" || w.source === "team";
  const suspended = w.outcome === "suspended";
  const lim = Math.max(1, w.strikes - 1);
  const dots = Array.from({ length: w.strikes }, (_, i) => i < w.active);

  return (
    <div className="zip" style={{ display: "contents" }}>
      <div className="overlay">
        <div className="modal sfmodal" role="alertdialog" aria-modal="true" aria-labelledby="cswt" aria-describedby="cswd">
          <div className="sfnm">
            <span className="sfnmi bad"><Ic n="alert" s={22} /></span>
            <h2 id="cswt">
              {suspended ? "Your account is suspended" : w.outcome === "final" ? "Final warning" : w.outcome === "blocked" ? `Your ${what} wasn’t shared` : `Warning ${w.strike_no} of ${lim}`}
            </h2>
            <p id="cswd">
              {removed ? `Your ${what} was removed` : `Your ${what} wasn’t shared`} because it breaks SME Hub’s community rules: {whyText(w.source, w.hit)}.
            </p>
            {w.excerpt && w.source !== "ai_image" && <p className="sfmut sm" style={{ fontStyle: "italic" }}>“{w.excerpt}{w.excerpt.length >= 160 ? "…" : ""}”</p>}
            {w.outcome !== "blocked" && (
              <div className="cswdots" role="img" aria-label={`${w.active} of ${w.strikes} strikes`}>
                {dots.map((on, i) => <i key={i} className={on ? "on" : ""} />)}
                <span className="sfmut sm">{w.active} of {w.strikes} strikes</span>
              </div>
            )}
            <p>{warningLine(w.outcome, w.strike_no, w.strikes)}</p>
            {suspended ? (
              <p className="sfmut sm">Your profile, posts and comments are hidden while your account is suspended. If you think this is a mistake, email <a href="mailto:support@smehub.ca?subject=Please%20review%20my%20account">support@smehub.ca</a>.</p>
            ) : (
              <p className="sfmut sm">Everyone gets the same two warnings, whatever their plan or role. Think it’s a mistake? Email <a href="mailto:support@smehub.ca?subject=Please%20review%20my%20warning">support@smehub.ca</a> and the team will look again.</p>
            )}
            <div className="sfjf" style={{ gap: 8, flexWrap: "wrap" }}>
              <Link className="btn ghost" href="/policies/community-guidelines" onClick={ok}>Read the rules</Link>
              <button ref={btn} type="button" className="btn dark" onClick={ok}>I understand</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
