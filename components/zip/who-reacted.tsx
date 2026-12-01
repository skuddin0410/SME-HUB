"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ic } from "@/components/zip/ic";
import { ZipAv } from "@/components/zip/bits";
import { RxIcon } from "@/components/zip/rx-icon";
import { ConnectBtn } from "@/components/zip/member-actions";
import { whoReacted, type Reactor, type Reposter } from "@/app/(hub)/reaction-list-actions";
import { reactionLabel, type ReactionKind } from "@/lib/reactions";

/**
 * Round 3 (item 5): the reaction summary on a post opens the list of who reacted. Resting on it shows the first few
 * names; selecting it opens everyone, with a tab per reaction type, View profile and Connect. Signed-in members only.
 */
export function WhoReacted({ postId, postKind, signedIn, total, reposts = 0, children }: { postId: string; postKind?: string | null; signedIn: boolean; total: number; reposts?: number; children?: React.ReactNode }) {
  const router = useRouter();
  const [list, setList] = useState<Reactor[] | null>(null);
  const [reps, setReps] = useState<Reposter[]>([]);
  const [start, setStart] = useState<"all" | "reposts">("all");
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loaded = useRef<number>(-1);

  const load = () => {
    if (!signedIn || loaded.current === total * 1000 + reposts) return;
    loaded.current = total * 1000 + reposts;
    whoReacted(postId)
      .then((r) => (r.ok ? (setList(r.list), setReps(r.reposts), setErr("")) : setErr(r.error)))
      .catch(() => setErr("Could not load who reacted. Try again."));
  };
  const enter = () => {
    if (!signedIn) return;
    timer.current = setTimeout(() => { load(); setPeek(true); }, 350);
  };
  const leave = () => {
    if (timer.current) clearTimeout(timer.current);
    setPeek(false);
  };
  const click = (tab: "all" | "reposts" = "all") => {
    if (!signedIn) return router.push("/auth/login");
    leave();
    load();
    setStart(tab);
    setOpen(true);
  };

  const names = (list ?? []).slice(0, 5).map((r) => (r.me ? "You" : r.name));
  const more = total - names.length;

  return (
    <span className="wrwrap" onMouseEnter={enter} onMouseLeave={leave}>
      {total > 0 && (
        <button type="button" className="rxsumwrap wrbtn" onClick={() => click("all")} aria-haspopup="dialog" aria-label={signedIn ? `See who reacted (${total})` : "Sign in to see who reacted"}>
          {children}
        </button>
      )}
      {/* Update 78: "2 reposts" opens who reposted */}
      {reposts > 0 && (
        <button type="button" className="wrbtn wrrep" onClick={() => click("reposts")} aria-haspopup="dialog" aria-label={signedIn ? `See who reposted (${reposts})` : "Sign in to see who reposted"}>
          {total > 0 && <span aria-hidden="true">· </span>}{reposts} {reposts === 1 ? "repost" : "reposts"}
        </button>
      )}
      {peek && !open && list && list.length > 0 && (
        <span className="wrpeek" role="tooltip">
          {names.map((n, i) => <span key={i}>{n}</span>)}
          {more > 0 && <span className="wrmore">and {more} more</span>}
        </span>
      )}
      {open && <ReactorsDialog list={list} reps={reps} first={start} err={err} postKind={postKind} total={total} onClose={() => setOpen(false)} />}
    </span>
  );
}

function ReactorsDialog({ list, reps, first, err, postKind, total, onClose }: { list: Reactor[] | null; reps: Reposter[]; first: "all" | "reposts"; err: string; postKind?: string | null; total: number; onClose: () => void }) {
  const [tab, setTab] = useState<ReactionKind | "all" | "reposts">(first);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = o; };
  }, [onClose]);
  const root = typeof document !== "undefined" ? (document.querySelector(".zip") as HTMLElement | null) ?? document.body : null;
  if (!root) return null;

  const kinds: ReactionKind[] = [];
  for (const r of list ?? []) if (!kinds.includes(r.kind)) kinds.push(r.kind);
  const shown: (Reposter & { kind?: ReactionKind })[] = tab === "reposts" ? reps : (list ?? []).filter((r) => tab === "all" || r.kind === tab);

  return createPortal(
    <div className="overlay" onClick={onClose}>
      <div className="modal wrmodal" role="dialog" aria-modal="true" aria-labelledby="wrt" onClick={(e) => e.stopPropagation()}>
        <div className="wrtop">
          <h2 id="wrt">{tab === "reposts" ? "Reposts" : "Reactions"}</h2>
          <button ref={close} type="button" className="iconbtn" onClick={onClose} aria-label="Close"><Ic n="x" s={18} /></button>
        </div>
        {(kinds.length > 1 || reps.length > 0) && (
          <div className="wrtabs" role="tablist" aria-label="Reaction type">
            {total > 0 && <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>All {total}</button>}
            {kinds.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                <RxIcon kind={k} size={16} />{reactionLabel(k, postKind)} {(list ?? []).filter((r) => r.kind === k).length}
              </button>
            ))}
            {reps.length > 0 && <button type="button" role="tab" aria-selected={tab === "reposts"} onClick={() => setTab("reposts")}><Ic n="repost" s={15} />Reposts {reps.length}</button>}
          </div>
        )}
        <div className="wrlist" aria-live="polite">
          {err ? <p className="wrerr">{err}</p> : list === null ? <p className="wrnote">Loading…</p> : shown.length === 0 ? <p className="wrnote">{tab === "reposts" ? "No reposts yet." : "No reactions yet."}</p> : (
            <ul>
              {shown.map((r) => (
                <li key={r.id}>
                  <Link href={`/members/${r.id}`} className="wrwho" onClick={onClose}>
                    <span className="wrav"><ZipAv name={r.name} src={r.avatar} />{r.kind && <span className="wrk"><RxIcon kind={r.kind} size={16} /></span>}</span>
                    <span className="wrtxt">
                      <b>{r.me ? `${r.name} (you)` : r.name}</b>
                      {r.headline && <small>{r.headline}</small>}
                      {r.business && <small className="wrbiz"><Ic n="store" s={12} />{r.business}</small>}
                    </span>
                  </Link>
                  {!r.me && (
                    <span className="wracts">
                      <Link className="btn sm ghost" href={`/members/${r.id}`} onClick={onClose}>View profile</Link>
                      {r.link !== "connected" && <ConnectBtn otherId={r.id} initial={r.link} signedIn small />}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="wrfoot">Only signed-in members can see who reacted or reposted.</p>
      </div>
    </div>,
    root,
  );
}
