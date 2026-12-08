"use client";

import { safetyPlain, showSafety } from "@/lib/safety/client";
import { useListMotion } from "@/components/zip/animated-list";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Loader2, Pencil, Reply, Trash2 } from "lucide-react";
import { addComment, deleteComment, editComment, reportComment } from "@/app/(hub)/actions";
import { ZipAv } from "@/components/zip/bits";
import { toast } from "@/components/toast";
import type { CommentRow, Profile } from "@/lib/hub";
import { CommentLike, LevelPill } from "@/components/recognition";
import { canEdit } from "@/lib/feed-rules";
import { LinkedText } from "@/components/zip/short-link";
import { humanToken } from "@/components/safety/human-token";
import { EmojiButton, insertAt } from "@/components/zip/emoji-button";
import { MentionPicker, mentionsIn, rememberMentions } from "@/components/zip/mention-picker";

type Me = (Pick<Profile, "id" | "full_name" | "avatar_url"> & { headline?: string | null }) | null;

// Nov 29: zip classes (the hub's own button colours), so the button text is always readable
const INPUT = "cbox";
const SEND = "btn sm cbtn";

/**
 * A comment box that grows with what is written. Enter sends; Shift+Enter starts a new line (as in messages).
 * While a language's input method is composing (Chinese, Japanese, Korean), Enter finishes the word instead.
 */
function CommentBox({ value, onChange, onSend, ...rest }: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & { value: string; onChange: (v: string) => void; onSend?: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // back to one line once the comment is sent
  useEffect(() => {
    if (!value && ref.current) ref.current.style.height = "";
  }, [value]);
  return (
    <div className="cmbox relative min-w-0 flex-1">
    <textarea
      {...rest}
      ref={ref}
      rows={1}
      value={value}
      className={INPUT}
      onChange={(e) => {
        onChange(e.target.value);
        const t = e.currentTarget;
        t.style.height = "auto";
        t.style.height = `${Math.min(t.scrollHeight, 160)}px`;
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (onSend) onSend();
          else {
            // the form's own send, with its checks; not while the button is waiting (no double comments)
            const form = e.currentTarget.form;
            const btn = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
            if (form && !btn?.disabled) form.requestSubmit();
          }
        }
      }}
    />
      {/* Dec 4: type @ to mention a member */}
      <MentionPicker target={ref} value={value} onChange={onChange} />
      {/* Update 78: emoji for comments and replies */}
      <EmojiButton disabled={rest.disabled} onPick={(x) => {
        const { next, caret } = insertAt(ref.current, value, x);
        onChange(next);
        requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(caret, caret); });
      }} />
    </div>
  );
}

/** Comments with one level of replies. Edit and delete follow the database's rules (a ten-minute edit window). */
export function CommentThread({
  postId,
  me,
  isStaff,
  closed,
  list,
  setList,
  onCount,
  onNote,
  flat = false,
  firstShown,
  more = 10,
}: {
  postId: string;
  me: Me;
  isStaff: boolean;
  closed: boolean;
  list: CommentRow[] | null;
  setList: (fn: (l: CommentRow[] | null) => CommentRow[] | null) => void;
  onCount: (by: number) => void;
  onNote: (text: string) => void;
  /** one flat list instead of replies under the comment they answer */
  flat?: boolean;
  /** comments shown at first, and how many more each "Load more" adds */
  firstShown?: number;
  more?: number;
}) {
  const [shown, setShown] = useState(firstShown ?? 99);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [busy, start] = useTransition();
  // Update 63 (review item 2): report a comment, with a reason
  const report = async (id: string, reason: string) => {
    setReporting(null);
    try {
      await reportComment(id, reason);
      setReported((s) => new Set(s).add(id));
      toast("Thanks. The SMB Circle team will review it.");
    } catch {
      toast("Could not send the report. Try again.");
    }
  };
  const listRef = useListMotion<HTMLDivElement>();

  const { tops, replies } = useMemo(() => {
    const tops = (list ?? []).filter((c) => flat || !c.parent_id);
    const replies = new Map<string, CommentRow[]>();
    if (!flat) for (const c of list ?? []) if (c.parent_id) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
    return { tops, replies };
  }, [list, flat]);

  // Motion phase 1: the comment appears the moment it is sent; if saving fails it is taken back out and the text returns
  const send = (body: string, parentId: string | null, done: () => void) => {
    if (!body.trim() || !me) return;
    const tmp: CommentRow = {
      id: `tmp-${Date.now()}`, body: body.trim().slice(0, 2000), mentions: mentionsIn(body), created_at: new Date().toISOString(), edited_at: null, parent_id: parentId,
      author: { id: me.id, full_name: me.full_name, avatar_url: me.avatar_url, headline: me.headline ?? "", member_type: "owner" } as CommentRow["author"],
    };
    setList((l) => [...(l ?? []), tmp]);
    onCount(1);
    done();
    humanToken()
      .then((human) => addComment(postId, body, parentId, human, mentionsIn(body)))
      .then((r) => {
        if ("id" in r) return setList((l) => (l ?? []).map((c) => (c.id === tmp.id ? r : c)));
        // Update 41: stopped by a welcome-week limit, or held for the Hub team to check
        setList((l) => (l ?? []).filter((c) => c.id !== tmp.id));
        onCount(-1);
        if ("held" in r) return onNote("Thanks. Your comment is being checked by the SMB Circle team and will appear once it’s approved.");
        setDraft(body);
        if (!showSafety(r.error)) onNote(safetyPlain(r.error) ?? "Could not post your reply. Try again.");
      })
      .catch((e) => {
        setList((l) => (l ?? []).filter((c) => c.id !== tmp.id));
        onCount(-1);
        setDraft(body);
        onNote(e instanceof Error && e.message.includes("closed") ? "Comments are closed on this post." : "Could not post your reply. Try again.");
      });
  };

  const save = (c: CommentRow) => {
    start(async () => {
      try {
        const updated = await editComment(c.id, text, mentionsIn(text));
        setList((l) => (l ?? []).map((x) => (x.id === c.id ? updated : x)));
        setEditing(null);
      } catch {
        onNote("The edit window has closed.");
        setEditing(null);
      }
    });
  };

  const remove = (c: CommentRow) => {
    const gone = new Set([c.id, ...(replies.get(c.id) ?? []).map((r) => r.id)]);
    setList((l) => (l ?? []).filter((x) => !gone.has(x.id)));
    onCount(-gone.size);
    deleteComment(c.id).catch(() => onNote("Could not delete the comment."));
  };

  const one = (c: CommentRow, isReply: boolean) => {
    const sending = c.id.startsWith("tmp-");
    const own = c.author.id === me?.id && !sending;
    return (
      // Update 63 (review item 2): the member's photo beside every comment and reply (photo and name open the profile);
      // replies sit under a thin line; Reply and Report are always visible.
      <div key={c.id} aria-busy={sending || undefined} style={sending ? { opacity: 0.7 } : undefined} className={`cmrow flex items-start gap-2 ${isReply ? "cmreply" : ""}`}>
      <Link href={`/members/${c.author.id}`} className="cmav" aria-label={`${c.author.full_name || "Member"}'s profile`} tabIndex={-1}>
        <ZipAv name={c.author.full_name || "M"} src={c.author.avatar_url} size="s" />
      </Link>
      <div className="min-w-0 flex-1">
      <div className="cin group p-2.5 rounded-xl bg-[#F5F5F6]/75 border border-[#E5E5E8]/70">
        <div className="flex items-center justify-between gap-2">
          {/* Round 5 (item 1): the full name always shows and never shortens; the headline moves to a second line,
              at most two lines (one on phones), and is the part that gets shortened. Hover or focus shows both in full. */}
          <div className="cmwho min-w-0" title={c.author.headline ? `${c.author.full_name || "Member"} · ${c.author.headline}` : undefined}>
            <span className="cmnameline">
              <Link href={`/members/${c.author.id}`} className="cmname text-xs font-bold text-zinc-900 hover:underline" aria-label={c.author.headline ? `${c.author.full_name || "Member"}, ${c.author.headline}` : undefined}>
                {c.author.full_name || "Member"}
              </Link>
              <LevelPill level={c.author.level} name={c.author.levelName} />
              {c.edited_at && <span className="text-[0.6562rem] text-zinc-400">(edited)</span>}
            </span>
            {c.author.headline && <span className="cmhl text-[0.6562rem] text-zinc-500">{c.author.headline}</span>}
          </div>
          <div className="flex items-center gap-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
            {own && canEdit(c.created_at) && (
              <button type="button" aria-label="Edit comment" onClick={() => { rememberMentions(c.mentions); setEditing(c.id); setText(c.body); }} className="text-zinc-400 hover:text-zinc-900">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {(own || (isStaff && !sending)) && (
              <button type="button" aria-label="Delete comment" onClick={() => remove(c)} className="text-zinc-400 hover:text-rose-600">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {editing === c.id ? (
          <div className="mt-1.5 flex items-end gap-2">
            <CommentBox value={text} onChange={setText} onSend={() => { if (!busy && text.trim()) save(c); }} maxLength={2000} aria-label="Edit your comment" autoFocus />
            <button type="button" disabled={busy || !text.trim()} onClick={() => save(c)} className={SEND}>Save</button>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-zinc-500">Cancel</button>
          </div>
        ) : (
          <p className="text-xs text-zinc-800 mt-1 leading-relaxed whitespace-pre-wrap break-words"><LinkedText text={c.body} mentions={c.mentions} /></p>
        )}
      </div>
        {me && !sending && (
          <div className="cmacts">
            {c.author.id !== me.id ? <CommentLike id={c.id} likes={c.likes ?? 0} liked={!!c.liked} /> : (c.likes ?? 0) > 0 ? <span>{c.likes} like{c.likes === 1 ? "" : "s"}</span> : null}
            {!flat && !isReply && !closed && (
              <button type="button" onClick={() => { setReplyTo(replyTo === c.id ? null : c.id); setDraft(""); }}>
                <Reply className="h-3 w-3" /> Reply
              </button>
            )}
            {c.author.id !== me.id && (reported.has(c.id) ? <span>Reported</span> : (
              <button type="button" onClick={() => setReporting(reporting === c.id ? null : c.id)} aria-expanded={reporting === c.id}>Report</button>
            ))}
          </div>
        )}
        {reporting === c.id && (
          <div className="cmreport" role="group" aria-label="Why are you reporting this comment?">
            <span>Why?</span>
            {[["spam", "Spam"], ["harassment", "Harassment"], ["inappropriate", "Inappropriate"], ["misinformation", "False information"], ["other", "Something else"]].map(([k, l]) => (
              <button key={k} type="button" onClick={() => report(c.id, k)}>{l}</button>
            ))}
          </div>
        )}
      </div>
      </div>
    );
  };

  return (
    <div className="cthread space-y-3">
      <div ref={listRef} className="space-y-2">
        {list === null && (
          <>
            <div className="skeleton h-14 w-full !rounded-xl" />
            <div className="skeleton h-14 w-2/3 !rounded-xl" />
          </>
        )}
        {tops.slice(0, shown).map((c) => (
          <div key={c.id} className="space-y-2">
            {one(c, false)}
            {(replies.get(c.id) ?? []).map((r) => one(r, true))}
            {replyTo === c.id && me && (
              <form
                className="cmreplyform flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(draft, c.id, () => { setDraft(""); setReplyTo(null); });
                }}
              >
                <CommentBox autoFocus value={draft} onChange={setDraft} maxLength={2000} placeholder={`Reply to ${c.author.full_name || "this comment"}`} aria-label="Write a reply" />
                <button type="submit" disabled={busy || !draft.trim()} className={SEND}>Reply</button>
              </form>
            )}
          </div>
        ))}
        {tops.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + more)} className="text-xs font-semibold text-blue-700 hover:underline">
            Load {Math.min(more, tops.length - shown)} more {tops.length - shown === 1 ? "comment" : "comments"}
          </button>
        )}
        {list?.length === 0 && <p className="text-xs text-zinc-500">No replies yet. Start the conversation.</p>}
      </div>

      {closed ? (
        <p className="rounded-xl bg-[#F5F5F6] px-3 py-2 text-xs text-zinc-600">Comments are closed on this post.</p>
      ) : me ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(replyTo ? "" : draft, null, () => setDraft(""));
          }}
          className="flex items-end gap-2"
        >
          <CommentBox value={replyTo ? "" : draft} onChange={setDraft} disabled={!!replyTo} maxLength={2000} placeholder="Add a thoughtful reply..." aria-label="Add a comment" />
          <button type="submit" disabled={busy || !!replyTo || !draft.trim()} className={SEND}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Comment
          </button>
        </form>
      ) : (
        <p className="text-xs text-zinc-500">
          <Link href="/auth/login" className="font-semibold text-blue-600 hover:underline">Sign in</Link> to join the conversation.
        </p>
      )}
    </div>
  );
}
