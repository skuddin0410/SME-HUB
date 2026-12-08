"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { followThread, replyToThread, similarAnswers, solveAnswer, voteReply } from "@/app/(hub)/thread-actions";
import { TOPICS, topicLabel } from "@/lib/unstuck";
import { ZipAv } from "@/components/zip/bits";
import { Ic } from "@/components/zip/ic";
import { LinkedText } from "@/components/zip/short-link";
import { toast } from "@/components/toast";
import { safetyPlain, showSafety } from "@/lib/safety/client";
import type { AdvisorInfo, Promo, Reply } from "@/lib/threads";

/**
 * Update 42: the reply box, sorting, Helpful votes and Advisor/host answers on a thread page.
 * Update 75 (feedback round 2): Follow discussion, Share to feed, replies under any reply, the asker's one follow-up
 * and Solved on Ask an Advisor, each Advisor's field and province, and Friday promotions with their own fields,
 * an end date (Active or Ended) and "Interested".
 */

type Props = {
  threadId: string;
  title: string;
  kind: "mon" | "wed" | "fri" | "group";
  replies: Reply[];
  me: { id: string; full_name: string | null; avatar_url: string | null; province?: string } | null;
  open: boolean;
  /** the viewer posted this week's Friday promotion */
  promoted: boolean;
  /** the viewer may answer under replies as an Advisor, the host or the team */
  canAnswer: boolean;
  nextDay: string;
  following: boolean;
  advisors: Record<string, AdvisorInfo>;
  /** Update 83: the topic each Ask an Advisor question was filed under */
  topics?: Record<string, string>;
};

const PLACEHOLDER = { wed: "Your question for the Advisors", mon: "Write your reply", group: "Write your reply", fri: "" };

const today = () => new Date().toISOString().slice(0, 10);
const ended = (p?: Promo | null) => !!p?.ends && p.ends < today();
const nice = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" });

function AdvisorLine({ info }: { info?: AdvisorInfo }) {
  if (!info || (!info.field && !info.province)) return null;
  return <small className="ccadinfo">{[info.field, info.province].filter(Boolean).join(" · ")}</small>;
}

/** Update 83 (feedback round 4): Advisors carry a "Verified SMB Circle Advisor" badge wherever they answer. */
const VerifiedBadge = () => <em className="ccad ccverified" title="Checked by the CanadianSME team"><Ic n="check" s={10} />Verified SMB Circle Advisor</em>;

/** Waiting (no Advisor answer yet), Answered, or Resolved (the member marked an answer as solved). */
const qStatus = (r: Reply, solved: Record<string, boolean>) =>
  r.answers.some((a) => solved[a.id] ?? !!a.solved_at) ? "resolved" : r.answers.some((a) => a.is_advisor) ? "answered" : "waiting";
const Q_LABEL = { waiting: "Waiting for an Advisor", answered: "Answered", resolved: "Resolved" } as const;

function Who({ r, info }: { r: Reply; info?: AdvisorInfo }) {
  const a = r.author;
  return (
    <div className="ccrh">
      <ZipAv name={a?.full_name || "Member"} src={a?.avatar_url} size="s" />
      <span>
        {a ? <Link href={`/members/${a.id}`} className="namebtn"><b>{a.full_name}</b></Link> : <b>A member</b>}
        {r.is_host && <em className="cchost">Host</em>}
        {r.is_advisor && <VerifiedBadge />}
        <small>{a?.headline ?? ""}</small>
        {r.is_advisor && <AdvisorLine info={info} />}
      </span>
    </div>
  );
}

/** A Friday promotion shown as a small card: what, who for, this week's offer, where, and its link. */
function PromoCard({ r }: { r: Reply }) {
  const p = r.promo!;
  const rows: [string, string | undefined][] = [["What we do", p.does], ["Who we help", p.helps], ["This week’s offer", p.offer], ["Where", p.where]];
  return (
    <div className="ccpromo">
      <span className={`ccstatus ${ended(p) ? "off" : "on"}`}>{ended(p) ? "Ended" : p.ends ? `Active until ${nice(p.ends)}` : "Active this week"}</span>
      <p className="ccptitle"><LinkedText text={r.body} /></p>
      <dl>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {p.link && <a className="btn sm" href={p.link} target="_blank" rel="noopener nofollow ugc">{p.cta || "Learn more"}<span className="sr-only"> (opens in a new tab)</span></a>}
        {p.biz && <Link className="btn sm ghost" href={`/businesses/${p.biz}`}>See the business page</Link>}
      </span>
    </div>
  );
}

export function ThreadView({ threadId, title, kind, replies, me, open, promoted, canAnswer, nextDay, following, advisors, topics = {} }: Props) {
  const router = useRouter();
  const fri = kind === "fri";
  const [sort, setSort] = useState<"top" | "new" | "near">(fri ? "new" : "top");
  const [draft, setDraft] = useState("");
  const [promo, setPromo] = useState<Promo>({});
  const [answering, setAnswering] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [votes, setVotes] = useState<Record<string, { on: boolean; n: number }>>({});
  const [solved, setSolved] = useState<Record<string, boolean>>({});
  const [follow, setFollow] = useState(following);
  const [busy, start] = useTransition();
  const [done, setDone] = useState(promoted);
  // Update 83: Ask an Advisor questions choose a topic, and earlier answers that look alike show before posting
  const wed = kind === "wed";
  const [topic, setTopic] = useState("");
  const [similar, setSimilar] = useState<Awaited<ReturnType<typeof similarAnswers>>>([]);
  useEffect(() => {
    if (!wed || draft.trim().length < 12) { setSimilar([]); return; }
    const t = setTimeout(() => { similarAnswers(draft).then(setSimilar).catch(() => setSimilar([])); }, 700);
    return () => clearTimeout(t);
  }, [draft, wed]);

  const list = useMemo(() => {
    const l = [...replies];
    const score = (r: Reply) => votes[r.id]?.n ?? r.helpful;
    const near = (r: Reply) => (me?.province && new RegExp(`\\b${me.province}\\b`).test(r.promo?.where ?? "") ? 1 : 0);
    if (sort === "top") l.sort((a, b) => score(b) - score(a) || b.created_at.localeCompare(a.created_at));
    else if (sort === "near") l.sort((a, b) => near(b) - near(a) || Number(ended(a.promo)) - Number(ended(b.promo)) || b.created_at.localeCompare(a.created_at));
    else l.sort((a, b) => (fri ? Number(ended(a.promo)) - Number(ended(b.promo)) : 0) || b.created_at.localeCompare(a.created_at));
    return l;
  }, [replies, sort, votes, me, fri]);
  const total = replies.reduce((n, r) => n + 1 + r.answers.length, 0);

  const send = (text: string, parent: string | null, after: () => void, fields: Promo | null = null) =>
    start(async () => {
      const r = await replyToThread(threadId, text, parent, fields as Record<string, string> | null, wed && !parent ? topic || null : null).catch(() => ({ error: "Your reply didn’t post. Try again." }) as { error: string });
      if ("error" in r && r.error) {
        if (!showSafety(r.error)) toast(safetyPlain(r.error) ?? r.error);
        return;
      }
      after();
      setFollow(true);
      if ("held" in r && r.held) return toast("Thanks. Your reply is being checked by the SMB Circle team and will appear once it’s approved.");
      if (fri && !parent) {
        setDone(true);
        toast("Posted. Members see it in this week’s Friday thread.");
      } else toast(parent ? "Reply posted" : "Posted");
      router.refresh();
    });

  const vote = (r: Reply) => {
    if (!me) return router.push("/auth/sign-up");
    const cur = votes[r.id] ?? { on: r.voted, n: r.helpful };
    const next = { on: !cur.on, n: cur.n + (cur.on ? -1 : 1) };
    setVotes((v) => ({ ...v, [r.id]: next }));
    voteReply(r.id, next.on)
      .then((x) => {
        if (x.error) { setVotes((v) => ({ ...v, [r.id]: cur })); toast(x.error); }
        else if (typeof x.n === "number") setVotes((v) => ({ ...v, [r.id]: { on: next.on, n: x.n! } }));
      })
      .catch(() => { setVotes((v) => ({ ...v, [r.id]: cur })); toast("That didn’t save. Try again."); });
  };

  const toggleFollow = () => {
    if (!me) return router.push("/auth/sign-up");
    const next = !follow;
    setFollow(next);
    followThread(threadId, next)
      .then((x) => {
        if (x.error) { setFollow(!next); toast(x.error); }
        else toast(next ? "Following. We’ll tell you about new replies." : "You won’t hear about new replies.");
      })
      .catch(() => setFollow(!next));
  };

  const solve = (a: Reply, on: boolean) => {
    setSolved((s) => ({ ...s, [a.id]: on }));
    solveAnswer(a.id, on).then((x) => { if (x.error) { setSolved((s) => ({ ...s, [a.id]: !on })); toast(x.error); } else router.refresh(); });
  };

  const postPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return toast("Add your business name and a one-line pitch first");
    if (!promo.does?.trim() && !promo.offer?.trim()) return toast("Say what you do or this week’s offer");
    if (promo.link && !/^https?:\/\//i.test(promo.link)) return toast("Add a link that starts with https://");
    send(name, null, () => { setDraft(""); setPromo({}); }, promo);
  };
  const field = (k: keyof Promo, label: string, ph: string, type = "text") => (
    <label className="ccf">
      <span>{label}</span>
      <input type={type} maxLength={k === "link" ? 300 : 200} placeholder={ph} value={promo[k] ?? ""} min={type === "date" ? today() : undefined} onChange={(e) => setPromo((p) => ({ ...p, [k]: e.target.value }))} />
    </label>
  );

  // who may reply under a reply: Advisors and the team on Wednesday (and the asker, once); anyone on other days
  const replyLabel = (r: Reply) => {
    if (!me || !open) return null;
    if (kind === "wed") {
      if (canAnswer) return "Answer";
      if (r.author?.id === me.id && !r.answers.some((a) => a.author?.id === me.id)) return "Ask a follow-up";
      return null;
    }
    return "Reply";
  };

  return (
    <>
      <div className="ccacts">
        <button type="button" className="btn sm ghost" aria-pressed={follow} onClick={toggleFollow}>
          <Ic n={follow ? "check" : "bell"} s={14} />{follow ? "Following" : "Follow discussion"}
        </button>
        {me && <Link className="btn sm ghost" href={`/feed?share=${encodeURIComponent(`/thread/${kind === "group" ? threadId : kind}`)}&title=${encodeURIComponent(title)}`}><Ic n="repost" s={14} />Share to feed</Link>}
        <Link className="btn sm ghost" href="/thread/archive"><Ic n="clock" s={14} />Earlier weeks</Link>
      </div>

      {!me ? (
        <div className="ccjoin"><span>Join free to add yours.</span><Link className="btn sm dark" href="/auth/sign-up">Join free</Link></div>
      ) : !open ? (
        <div className="ccjoin"><Ic n="clock" s={15} /><span>This thread is archived. A new one opens on {nextDay}.</span></div>
      ) : fri && done ? (
        <div className="ccdone"><Ic n="check" s={15} /><span>You’ve posted your promotion for this week. Next one opens on Friday.</span></div>
      ) : fri ? (
        <form className="ccpform" onSubmit={postPromo} aria-label="Your promotion for this week">
          <label className="ccf wide">
            <span>Business name and a one-line pitch</span>
            <input maxLength={200} placeholder="Maple Bakery: fresh bread for Toronto cafes" value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          {field("does", "What you do", "Small-batch bread and pastry")}
          {field("helps", "Who you help", "Cafes and restaurants")}
          {field("offer", "This week’s offer", "10% off a first wholesale order")}
          {field("where", "Location", "Toronto, ON")}
          {field("link", "Link (business page or booking)", "https://")}
          {field("cta", "Button text", "Book a tasting")}
          {field("ends", "Offer ends", "", "date")}
          <div className="ccfoot">
            <button type="submit" className="btn sm dark" disabled={busy}>Post my promotion</button>
          </div>
        </form>
      ) : (
        <>
        <form className="cccomp" onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return toast("Write your reply first"); if (wed && !topic) return toast("Choose a topic so the right Advisor sees your question"); send(draft, null, () => { setDraft(""); setTopic(""); }); }}>
          <span className="ccme"><ZipAv name={me.full_name || "Me"} src={me.avatar_url} size="s" /></span>
          <label className="sr" htmlFor="ccdraft">Your reply</label>
          <textarea id="ccdraft" rows={2} maxLength={2000} placeholder={PLACEHOLDER[kind]} value={draft} onChange={(e) => setDraft(e.target.value)} />
          {wed && (
            <label className="cctopic">
              <span className="sr">Topic</span>
              <select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic of your question">
                <option value="">Choose a topic…</option>
                {TOPICS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </label>
          )}
          <button type="submit" className="btn sm dark" disabled={busy}>Post</button>
        </form>
        {wed && similar.length > 0 && (
          <div className="ccsimilar" aria-live="polite">
            <p><Ic n="info" s={13} /> <b>Answered before.</b> One of these may already help:</p>
            <ul>
              {similar.map((x) => (
                <li key={x.id}><Link href={`/thread/${x.thread_id}#q-${x.id}`}>{x.question}</Link> <small className="muted">· answered by {x.advisor}{x.field ? ` (${x.field})` : ""}</small></li>
              ))}
            </ul>
            <Link className="small" href={`/thread/library?q=${encodeURIComponent(draft.slice(0, 80))}`}>Search the Advisor Knowledge Library</Link>
          </div>
        )}
        </>
      )}

      <div className="ccbar">
        <b>{total} {total === 1 ? "reply" : "replies"}</b>
        <span className="ccseg" role="radiogroup" aria-label="Sort">
          {(fri ? ([["new", "Newest"], ["near", "Near me"], ["top", "Most interest"]] as const) : ([["top", "Most helpful"], ["new", "Newest"]] as const)).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={sort === k} onClick={() => setSort(k)}>{l}</button>
          ))}
        </span>
      </div>

      {list.length === 0 ? (
        <div className="ccjoin"><span>No replies yet. Be the first.</span></div>
      ) : (
        <ol className="ccreplies">
          {list.map((r) => {
            const v = votes[r.id] ?? { on: r.voted, n: r.helpful };
            const label = replyLabel(r);
            const asker = kind === "wed" && me?.id === r.author?.id;
            return (
              <li key={r.id} id={`q-${r.id}`} className={`ccr${r.is_host ? " host" : ""}${fri && ended(r.promo) ? " ended" : ""}`}>
                <Who r={r} info={r.author ? advisors[r.author.id] : undefined} />
                {wed && !r.is_advisor && (
                  <span className="ccqmeta">
                    <span className={`ccqst ${qStatus(r, solved)}`}>{Q_LABEL[qStatus(r, solved)]}</span>
                    {topics[r.id] && <span className="tag">{topicLabel(topics[r.id])}</span>}
                  </span>
                )}
                {fri && r.promo ? <PromoCard r={r} /> : <p><LinkedText text={r.body} /></p>}
                {r.answers.map((a) => {
                  const isSolved = solved[a.id] ?? !!a.solved_at;
                  return (
                    <div key={a.id} className={`ccans${a.is_advisor ? "" : " member"}${isSolved ? " solved" : ""}`}>
                      <ZipAv name={a.author?.full_name || "Member"} src={a.author?.avatar_url} size="s" />
                      <div>
                        {a.author ? <Link href={`/members/${a.author.id}`} className="namebtn"><b>{a.author.full_name ?? "A member"}</b></Link> : <b>A member</b>}
                        {a.is_advisor ? <VerifiedBadge /> : a.is_host ? <em className="cchost">Host</em> : null}
                        {a.is_advisor && <AdvisorLine info={a.author ? advisors[a.author.id] : undefined} />}
                        {isSolved && <em className="ccsolved"><Ic n="check" s={11} />Solved</em>}
                        <p><LinkedText text={a.body} /></p>
                        {a.is_advisor && a.author && (
                          <span className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                            <Link href={`/members/${a.author.id}`} className="cclink">View profile</Link>
                            <Link href={`/members/${a.author.id}#consult`} className="cclink">Book a consultation</Link>
                            {asker && <button type="button" className="cchelp" aria-pressed={isSolved} onClick={() => solve(a, !isSolved)}>{isSolved ? "Solved" : "Mark as solved"}</button>}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="cchelp" aria-pressed={v.on} onClick={() => vote(r)}>
                    <Ic n={fri ? "hand" : "up"} s={13} />{fri ? "Interested" : "Helpful"} · {v.n}
                  </button>
                  {label && answering !== r.id && (
                    <button type="button" className="cchelp" onClick={() => { setAnswering(r.id); setAnswer(""); }}>{label}</button>
                  )}
                </span>
                {answering === r.id && (
                  <form className="cccomp" onSubmit={(e) => { e.preventDefault(); if (!answer.trim()) return; send(answer, r.id, () => { setAnswering(null); setAnswer(""); }); }}>
                    <label className="sr" htmlFor={`ans-${r.id}`}>{label}</label>
                    <textarea id={`ans-${r.id}`} rows={2} maxLength={2000} placeholder={label === "Ask a follow-up" ? "One follow-up question for the Advisors" : "Your reply"} value={answer} onChange={(e) => setAnswer(e.target.value)} autoFocus />
                    <button type="submit" className="btn sm dark" disabled={busy}>Post</button>
                    <button type="button" className="btn sm ghost" onClick={() => setAnswering(null)}>Cancel</button>
                  </form>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
