"use client";

import { safetyPlain, showSafety } from "@/lib/safety/client";
import { ScamWarning } from "@/components/safety/scam-warning";
import { LinkedText } from "@/components/zip/short-link";
import { useListMotion } from "@/components/zip/animated-list";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { markThreadRead, sendMessage } from "@/app/(hub)/actions";
import { sendBizMessage, setInquiryStatus } from "@/app/(hub)/business-actions";
import type { Author } from "@/lib/hub";
import { ZipAv } from "@/components/zip/bits";
import { FileInMessage, useAttachment } from "@/components/zip/message-file";
import type { MessageFile } from "@/lib/message-files";

export type Msg = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null } & Partial<MessageFile> & { preview?: string | null };
/** Dec 3 (SK): a conversation with a business. `mine`: the viewer wrote to the business (otherwise the viewer is on its team). */
export type BizMsg = { id: string; body: string; as_business: boolean; author_id: string; created_at: string } & Partial<MessageFile> & { preview?: string | null };
/** Dec 4: what a conversation list shows for the last message (a file with no words shows its name) */
const lastLine = (m: { body: string; file_name?: string | null }) => m.body || (m.file_name ? `📎 ${m.file_name}` : "");
export type BizThread = {
  id: string;
  kind: "message" | "quote";
  status: "open" | "answered" | "closed";
  last_at: string;
  company: { id: string; name: string; slug: string; logo_url: string | null };
  customer: Author;
  mine: boolean;
  messages: BizMsg[];
};
const BIZ = "b:";

/** A business's logo (or its first letter), square with rounded corners. */
function BizLogo({ c, size = 40 }: { c: BizThread["company"]; size?: number }) {
  return (
    <span className="bzlogo" style={{ width: size, height: size }} aria-hidden="true">
      {c.logo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.logo_url} alt="" /> : c.name.charAt(0).toUpperCase()}
    </span>
  );
}
/** The label on a business conversation: the business's logo and name, and "Quote request". */
function BizFlag({ b }: { b: BizThread }) {
  return (
    <span className="bzflag">
      <BizLogo c={b.company} size={14} />
      {b.mine ? "Business" : b.company.name}
      {b.kind === "quote" && <span className="bzq">Quote request</span>}
    </span>
  );
}

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Today";
  return d.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
const short = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? clock(iso) : d.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
};

type Filter = "all" | "unread" | "connections" | "business";

/**
 * The whole inbox lives in the browser once loaded, so switching conversations, filtering,
 * searching and sending are all instant. New messages arrive over a live connection.
 */
export function MessagingApp({
  me,
  people,
  initialMessages,
  startWith,
  prefill,
  scamWords = [],
  teamIds = [],
  initialBiz = [],
  startFilter,
}: {
  me: Author;
  people: Author[];
  initialMessages: Msg[];
  startWith: string | null;
  prefill: string;
  /** Update 41: the team's scam word list, for the "Be careful with this message" warning */
  scamWords?: string[];
  /** CMS Phase 6b: senders on the SMB Circle team (their messages get a team note, not the scam warning) */
  teamIds?: string[];
  initialBiz?: BizThread[];
  startFilter?: Filter;
}) {
  const threadsRef = useListMotion<HTMLDivElement>();
  const historyRef = useListMotion<HTMLDivElement>();
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [active, setActive] = useState<string | null>(startWith);
  const [filter, setFilter] = useState<Filter>(startFilter ?? "all");
  const [biz, setBiz] = useState<BizThread[]>(initialBiz);
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>(startWith && prefill ? { [startWith]: prefill } : {});
  const [pendingShare, setPendingShare] = useState(startWith ? "" : prefill);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // Dec 4: one file per message (uploaded as soon as it's picked)
  const file = useAttachment(setError);

  // conversations, newest first
  const threads = useMemo(() => {
    const map = new Map<string, { last: Msg; unread: number }>();
    for (const m of [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      const other = m.sender_id === me.id ? m.recipient_id : m.sender_id;
      const t = map.get(other) ?? { last: m, unread: 0 };
      t.last = m;
      if (m.recipient_id === me.id && !m.read_at) t.unread++;
      map.set(other, t);
    }
    return [...map.entries()]
      .map(([id, t]) => ({ id, person: byId.get(id), ...t }))
      .filter((t) => t.person)
      .sort((a, b) => b.last.created_at.localeCompare(a.last.created_at));
  }, [messages, me.id, byId]);

  const q = query.trim().toLowerCase();
  const listed = threads.filter(
    (t) => filter !== "business" && (filter !== "unread" || t.unread > 0) && (!q || t.person!.full_name.toLowerCase().includes(q) || t.last.body.toLowerCase().includes(q) || (t.last.file_name ?? "").toLowerCase().includes(q)),
  );
  // business conversations: the team sees "New" until someone replies (status open); the writer sees none
  const needsReply = (b: BizThread) => !b.mine && b.status === "open";
  const bizAt = (b: BizThread) => b.messages[b.messages.length - 1]?.created_at ?? b.last_at;
  const bizListed = biz.filter((b) => {
    if (filter === "connections") return false;
    if (filter === "unread" && !needsReply(b)) return false;
    const last = b.messages[b.messages.length - 1]?.body ?? "";
    return !q || b.company.name.toLowerCase().includes(q) || b.customer.full_name.toLowerCase().includes(q) || last.toLowerCase().includes(q);
  });
  const rows = [
    ...listed.map((t) => ({ key: t.id, at: t.last.created_at, t, b: null as BizThread | null })),
    ...bizListed.map((b) => ({ key: BIZ + b.id, at: bizAt(b), t: null as (typeof listed)[number] | null, b })),
  ].sort((x, y) => y.at.localeCompare(x.at));
  const activeBiz = active?.startsWith(BIZ) ? biz.find((b) => BIZ + b.id === active) ?? null : null;
  const started = new Set(threads.map((t) => t.id));
  const fresh = people.filter((p) => !started.has(p.id) && (!q || p.full_name.toLowerCase().includes(q)));
  const other = active && !activeBiz ? byId.get(active) : undefined;
  const history = active && !activeBiz
    ? messages.filter((m) => m.sender_id === active || m.recipient_id === active).sort((a, b) => a.created_at.localeCompare(b.created_at))
    : [];

  // people whose messages are waiting for a reply, oldest first when opened
  const waiting = threads.filter((t) => t.unread > 0);
  const names = waiting.map((t) => t.person!.full_name);
  const waitingNames = names.length <= 1 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

  const open = (id: string) => {
    if (id !== active && file.att) file.clear();
    setActive(id);
    setError(null);
    if (pendingShare) {
      setDrafts((d) => ({ ...d, [id]: d[id] ? d[id] : pendingShare }));
      setPendingShare("");
    }
    window.history.replaceState(null, "", id.startsWith(BIZ) ? `/messages?biz=${id.slice(BIZ.length)}` : `/messages?with=${id}`);
  };

  // reading a conversation clears its unread mark at once
  useEffect(() => {
    if (!active || active.startsWith(BIZ)) return;
    setMessages((all) => (all.some((m) => m.sender_id === active && !m.read_at) ? all.map((m) => (m.sender_id === active && !m.read_at ? { ...m, read_at: new Date().toISOString() } : m)) : all));
    markThreadRead(active).catch(() => {});
    box.current?.focus();
  }, [active, messages.length]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [active, history.length]);

  // live delivery
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`inbox-${me.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient_id=eq.${me.id}` }, (payload) => {
        const m = payload.new as Msg;
        setMessages((all) => (all.some((x) => x.id === m.id) ? all : [...all, m]));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [me.id]);

  const send = () => {
    if (!active || file.busy) return;
    const body = (drafts[active] ?? "").trim();
    const att = file.ready ? file.att : null;
    if (!body && !att) return;
    const temp: Msg = {
      id: `tmp-${Date.now()}`, sender_id: me.id, recipient_id: active, body, created_at: new Date().toISOString(), read_at: null,
      ...(att ? { file_path: att.path, file_name: att.name, file_size: att.size, file_type: att.type, preview: att.preview } : {}),
    };
    setMessages((all) => [...all, temp]);
    setDrafts((d) => ({ ...d, [active]: "" }));
    file.clear();
    setError(null);
    sendMessage(active, body, att ? { path: att.path, name: att.name } : null)
      .then((saved) => {
        if ("id" in saved) return setMessages((all) => all.map((m) => (m.id === temp.id ? { ...m, id: saved.id, created_at: saved.created_at, ...(att ? { file_name: saved.file_name, file_size: saved.file_size, file_type: saved.file_type } : {}) } : m)));
        // Update 41: a welcome-week or daily limit, or held for the Hub team to check
        setMessages((all) => all.filter((m) => m.id !== temp.id));
        if ("held" in saved) return setError("Your message is being checked by the SMB Circle team. It’s delivered once it’s approved.");
        setDrafts((d) => ({ ...d, [active]: body }));
        if (att) file.restore(att);
        if (!showSafety(saved.error)) setError(safetyPlain(saved.error) ?? "Could not send. Try again.");
      })
      .catch((e) => {
        setMessages((all) => all.filter((m) => m.id !== temp.id));
        setDrafts((d) => ({ ...d, [active]: body }));
        if (att) file.restore(att);
        setError(e instanceof Error ? e.message : "Could not send. Try again.");
      });
  };

  const sendBiz = (b: BizThread) => {
    const key = BIZ + b.id;
    const body = (drafts[key] ?? "").trim();
    if (file.busy) return;
    const att = file.ready ? file.att : null;
    if (!body && !att) return;
    const temp: BizMsg = {
      id: `tmp-${Date.now()}`, body, as_business: !b.mine, author_id: me.id, created_at: new Date().toISOString(),
      ...(att ? { file_path: att.path, file_name: att.name, file_size: att.size, file_type: att.type, preview: att.preview } : {}),
    };
    const put = (fn: (x: BizThread) => BizThread) => setBiz((all) => all.map((x) => (x.id === b.id ? fn(x) : x)));
    put((x) => ({ ...x, messages: [...x.messages, temp], status: x.mine ? "open" : "answered" }));
    setDrafts((d) => ({ ...d, [key]: "" }));
    file.clear();
    setError(null);
    sendBizMessage(b.id, body, att ? { path: att.path, name: att.name } : null)
      .then((saved) => {
        if ("id" in saved) return put((x) => ({ ...x, messages: x.messages.map((m) => (m.id === temp.id ? { ...m, id: saved.id, created_at: saved.created_at, ...(att ? { file_name: saved.file_name, file_size: saved.file_size, file_type: saved.file_type } : {}) } : m)) }));
        put((x) => ({ ...x, messages: x.messages.filter((m) => m.id !== temp.id), status: b.status }));
        setDrafts((d) => ({ ...d, [key]: body }));
        if (att) file.restore(att);
        setError(saved.error);
      })
      .catch(() => {
        put((x) => ({ ...x, messages: x.messages.filter((m) => m.id !== temp.id), status: b.status }));
        setDrafts((d) => ({ ...d, [key]: body }));
        if (att) file.restore(att);
        setError("Could not send. Try again.");
      });
  };
  const setBizStatus = (b: BizThread, status: "open" | "closed") => {
    setBiz((all) => all.map((x) => (x.id === b.id ? { ...x, status } : x)));
    setInquiryStatus(b.id, status).catch(() => {
      setBiz((all) => all.map((x) => (x.id === b.id ? { ...x, status: b.status } : x)));
      setError("Could not update this conversation. Try again.");
    });
  };

  // Motion phase 2: a moved conversation and a new message slide into place
  const pill = (key: Filter, label: string) => (
    <button type="button" className="chip" onClick={() => setFilter(key)} aria-pressed={filter === key}>
      {label}
    </button>
  );

  return (
    <div className="msgs">
      <div ref={threadsRef} className={cx("card threads", active && "hide-sm")} style={{ gap: 4 }}>
        <label className="sr" htmlFor="msq">Search messages</label>
        <input id="msq" className="field" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search messages" style={{ marginBottom: 6 }} />
        <div className="chips" role="group" aria-label="Show" style={{ marginBottom: 6 }}>
          {pill("all", "All")}
          {pill("unread", "Unread")}
          {pill("connections", "Connections")}
          {biz.length > 0 && pill("business", "Businesses")}
        </div>
        {pendingShare && <p className="small" style={{ color: "var(--link)", fontWeight: 600 }}>Choose who to send this post to.</p>}
        {filter !== "connections" &&
          rows.map(({ key, t, b }) => b ? (
            <button key={key} type="button" className="thread bzthread" aria-current={key === active} onClick={() => open(key)}>
              {b.mine ? <BizLogo c={b.company} /> : (
                <span className="bzavw"><ZipAv name={b.customer.full_name} src={b.customer.avatar_url} /><BizLogo c={b.company} size={18} /></span>
              )}
              <span className="stack grow" style={{ minWidth: 0 }}>
                <strong style={{ fontWeight: needsReply(b) ? 700 : 600 }}>{b.mine ? b.company.name : b.customer.full_name}</strong>
                <BizFlag b={b} />
                <span className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {(() => { const m = b.messages[b.messages.length - 1]; if (!m) return ""; const mineSide = b.mine ? !m.as_business : m.as_business; return `${mineSide ? (m.author_id === me.id ? "You: " : `${b.company.name}: `) : ""}${lastLine(m)}`; })()}
                </span>
              </span>
              <span className="muted small">{short(bizAt(b))}</span>
              {needsReply(b) && <span className="pill warn">New</span>}
              {b.status === "closed" && <span className="pill">Closed</span>}
            </button>
          ) : t && (
            <button key={t.id} type="button" className="thread" aria-current={t.id === active} onClick={() => open(t.id)}>
              <ZipAv name={t.person!.full_name} src={t.person!.avatar_url} />
              <span className="stack grow" style={{ minWidth: 0 }}>
                <strong style={{ fontWeight: t.unread ? 700 : 600 }}>{t.person!.full_name}</strong>
                <span className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {t.last.sender_id === me.id ? "You: " : ""}
                  {lastLine(t.last)}
                </span>
              </span>
              <span className="muted small">{short(t.last.created_at)}</span>
              {t.unread > 0 && <span className="pill warn">{t.unread}</span>}
            </button>
          ))}
        {filter !== "connections" && rows.length === 0 && (
          <p className="muted small" style={{ padding: 12, textAlign: "center" }}>{filter === "unread" ? "You are all caught up." : q ? "No conversations match." : filter === "business" ? "No business conversations yet." : "No conversations yet."}</p>
        )}
        {(filter === "connections" || (threads.length === 0 && biz.length === 0)) && (
          <>
            <span className="eyebrow" style={{ padding: "8px 10px 2px" }}>Start a conversation</span>
            {fresh.map((p) => (
              <button key={p.id} type="button" className="thread" onClick={() => open(p.id)}>
                <ZipAv name={p.full_name} src={p.avatar_url} size="s" />
                <span className="stack grow" style={{ minWidth: 0 }}>
                  <strong>{p.full_name}</strong>
                  <span className="muted small">{p.headline}</span>
                </span>
              </button>
            ))}
            {fresh.length === 0 && (
              <p className="muted small" style={{ padding: 12, textAlign: "center" }}>
                Messages are between connections. <Link href="/network" style={{ color: "var(--link)", fontWeight: 600 }}>Grow your network</Link>
              </p>
            )}
          </>
        )}
      </div>

      <div className={cx("card conv", !active && "hide-sm")}>
        {activeBiz ? (
          <BizConversation
            b={activeBiz}
            me={me}
            draft={drafts[BIZ + activeBiz.id] ?? ""}
            setDraft={(v) => setDrafts((d) => ({ ...d, [BIZ + activeBiz.id]: v }))}
            onSend={() => sendBiz(activeBiz)}
            onStatus={(st) => setBizStatus(activeBiz, st)}
            onBack={() => setActive(null)}
            error={error}
            scamWords={scamWords}
            attach={file}
          />
        ) : other ? (
          <>
            <div className="row">
              <button type="button" className="btn ghost sm show-sm" onClick={() => setActive(null)} aria-label="Back to conversations">← Back</button>
              <ZipAv name={other.full_name} src={other.avatar_url} />
              <div className="stack grow">
                <Link href={`/members/${other.id}`} className="namebtn">{other.full_name}</Link>
                <span className="muted small">{other.headline || "SMB Circle member"}</span>
              </div>
            </div>
            <div ref={historyRef} className="stack" style={{ gap: 8, padding: "12px 0", borderTop: "1px solid var(--line)", maxHeight: 460, overflowY: "auto" }}>
              {history.map((m, i) => {
                const prev = history[i - 1];
                const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
                return (
                  <div key={m.id} className="stack" style={{ gap: 8 }}>
                    {newDay && <span className="muted small" style={{ textAlign: "center" }}>{dayLabel(m.created_at)}</span>}
                    {m.sender_id !== me.id && <ScamWarning body={m.body} words={scamWords} from={m.sender_id} team={teamIds.includes(m.sender_id)} />}
                    <div className={cx("bubble", m.sender_id === me.id && "mine", m.file_name && "hasfile")} style={m.id.startsWith("tmp-") ? { opacity: 0.6 } : undefined} title={clock(m.created_at)}>
                      {m.file_name && <FileInMessage id={m.id} file={m as MessageFile} pending={m.id.startsWith("tmp-")} />}
                      {m.body && <LinkedText text={m.body} />}
                    </div>
                  </div>
                );
              })}
              <div ref={end} />
            </div>
            {error && <p className="small sterr" role="alert">{error}</p>}
            {file.chip}
            <div className="row">
              {file.button}
              <label className="sr" htmlFor="mdraft">Write a message</label>
              <input
                id="mdraft"
                ref={box}
                className="field grow"
                value={drafts[other.id] ?? ""}
                maxLength={4000}
                placeholder="Write a message"
                onChange={(e) => setDrafts((d) => ({ ...d, [other.id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button type="button" className="btn" onClick={send} disabled={file.busy || (!(drafts[other.id] ?? "").trim() && !file.ready)}>Send</button>
            </div>
          </>
        ) : (
          <div className="stack" style={{ margin: "auto", textAlign: "center", maxWidth: 360, padding: 24, alignItems: "center", gap: 8 }}>
            <strong>{waiting.length > 0 ? `${waiting.length} ${waiting.length === 1 ? "person is" : "people are"} waiting for your reply` : "Your messages"}</strong>
            <span className="muted small">
              {waiting.length > 0
                ? waitingNames
                : "Pick a conversation on the left, or start one with a connection."}
            </span>
            {waiting.length > 0 && (
              <button type="button" className="btn sm" onClick={() => open(waiting[waiting.length - 1].id)}>Open the oldest unread</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Dec 3 (SK): one business conversation. The writer talks to the business; the owner and team reply as the business. */
function BizConversation({ b, me, draft, setDraft, onSend, onStatus, onBack, error, scamWords, attach }: {
  b: BizThread; me: Author; draft: string; setDraft: (v: string) => void; onSend: () => void; onStatus: (s: "open" | "closed") => void;
  onBack: () => void; error: string | null; scamWords: string[]; attach: ReturnType<typeof useAttachment>;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [b.id, b.messages.length]);
  const closed = b.status === "closed";
  return (
    <>
      <div className="row">
        <button type="button" className="btn ghost sm show-sm" onClick={onBack} aria-label="Back to conversations">← Back</button>
        {b.mine ? <BizLogo c={b.company} /> : <span className="bzavw"><ZipAv name={b.customer.full_name} src={b.customer.avatar_url} /><BizLogo c={b.company} size={18} /></span>}
        <div className="stack grow" style={{ minWidth: 0 }}>
          {b.mine ? <Link href={`/businesses/${b.company.slug}`} className="namebtn">{b.company.name}</Link> : <Link href={`/members/${b.customer.id}`} className="namebtn">{b.customer.full_name}</Link>}
          <span className="muted small">
            {b.mine ? <>Your conversation with this business{b.kind === "quote" ? " · Quote request" : ""}</> : <>Wrote to <Link href={`/businesses/${b.company.slug}`} className="bzlink">{b.company.name}</Link>{b.kind === "quote" ? " · Quote request" : ""}. You reply as the business.</>}
          </span>
        </div>
        {!b.mine && (closed
          ? <button type="button" className="btn ghost sm" onClick={() => onStatus("open")}>Reopen</button>
          : <button type="button" className="btn ghost sm" onClick={() => onStatus("closed")}>Close</button>)}
      </div>
      <div className="stack" style={{ gap: 8, padding: "12px 0", borderTop: "1px solid var(--line)", maxHeight: 460, overflowY: "auto" }}>
        {b.messages.map((m, i) => {
          const prev = b.messages[i - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const mineSide = b.mine ? !m.as_business : m.as_business;
          const who = m.as_business ? (m.author_id === me.id ? null : b.company.name) : b.mine ? null : b.customer.full_name.split(" ")[0];
          return (
            <div key={m.id} className="stack" style={{ gap: 4 }}>
              {newDay && <span className="muted small" style={{ textAlign: "center" }}>{dayLabel(m.created_at)}</span>}
              {!mineSide && <ScamWarning body={m.body} words={scamWords} from={m.author_id} />}
              {who && mineSide && <span className="muted small" style={{ alignSelf: "flex-end" }}>{who}</span>}
              <div className={cx("bubble", mineSide && "mine", m.file_name && "hasfile")} style={m.id.startsWith("tmp-") ? { opacity: 0.6 } : undefined} title={clock(m.created_at)}>
                {m.file_name && <FileInMessage id={m.id} biz file={m as MessageFile} pending={m.id.startsWith("tmp-")} />}
                {m.body && <LinkedText text={m.body} />}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {error && <p className="small sterr" role="alert">{error}</p>}
      {closed ? (
        <p className="muted small" style={{ textAlign: "center" }}>{b.mine ? "The business closed this conversation." : "This conversation is closed. Reopen it to reply."}</p>
      ) : (
        <>
        {attach.chip}
        <div className="row">
          {attach.button}
          <label className="sr" htmlFor="bdraft">Write a message</label>
          <input
            id="bdraft"
            className="field grow"
            value={draft}
            maxLength={2000}
            placeholder={b.mine ? `Write to ${b.company.name}` : `Reply as ${b.company.name}`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onSend(); } }}
          />
          <button type="button" className="btn" onClick={onSend} disabled={attach.busy || (!draft.trim() && !attach.ready)}>Send</button>
        </div>
        </>
      )}
    </>
  );
}
