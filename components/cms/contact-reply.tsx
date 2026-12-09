"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { cmsContactNote, cmsContactReply, type InboxState } from "@/app/cms/inbox-actions";
import { fillReply } from "@/lib/cms-inbox-team";
import { BTN_OUTLINE, BTN_PRIMARY, SELECT } from "@/components/cms/ui";

export type SavedReply = { id: string; title: string; topic: string; topicLabel: string; body: string };

const AREA = "min-h-[9rem] w-full rounded-b-xl border-0 bg-white px-3 py-2.5 text-[0.875rem] leading-relaxed text-zinc-900 focus:outline-none";

/**
 * CMS Phase 6b (Dec 9, SK): reply to a contact message from the CMS, or keep a note for the team. Saved replies fill
 * in the person's and your first name; you can still edit before sending.
 */
export function ContactReply({ messageId, to, from, sender, me, topic, replies, handled }: {
  messageId: string; to: string; from: string; sender: string; me: string; topic: string; replies: SavedReply[]; handled: boolean;
}) {
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [body, setBody] = useState("");
  const [template, setTemplate] = useState("");
  const [rs, reply, sending] = useActionState<InboxState, FormData>(cmsContactReply.bind(null, messageId), {});
  const [ns, note, noting] = useActionState<InboxState, FormData>(cmsContactNote.bind(null, messageId), {});
  const state = mode === "reply" ? rs : ns;
  const pending = sending || noting;
  const sorted = [...replies].sort((a, b) => Number(b.topic === topic) - Number(a.topic === topic));
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => (mode === "reply" ? reply : note)(fd)); }}
      className="overflow-hidden rounded-xl border border-zinc-300 bg-white"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-3 py-2">
        <div role="tablist" aria-label="Reply or note" className="inline-flex overflow-hidden rounded-lg border border-zinc-300">
          {(["reply", "note"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
              className={`px-3 py-1 text-[0.8125rem] font-semibold ${mode === m ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>
              {m === "reply" ? "Reply" : "Note for the team"}
            </button>
          ))}
        </div>
        {mode === "reply" && (
          <>
            <select aria-label="Insert a saved reply" value="" className={`${SELECT} h-8`}
              onChange={(e) => { const r = replies.find((x) => x.id === e.target.value); if (r) { setBody(fillReply(r.body, sender, me)); setTemplate(r.id); } }}>
              <option value="">Saved replies…</option>
              {sorted.map((r) => <option key={r.id} value={r.id}>{r.title}{r.topicLabel ? ` · ${r.topicLabel}` : ""}</option>)}
            </select>
            <span className="text-[0.8125rem] text-zinc-500">To: {to} · From: {from}</span>
          </>
        )}
        {mode === "note" && <span className="text-[0.8125rem] text-zinc-500">Only the team sees notes.</span>}
      </div>
      <input type="hidden" name="template" value={template} />
      <textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={8} maxLength={6000} aria-label={mode === "reply" ? "Your reply" : "Your note"}
        placeholder={mode === "reply" ? `Write to ${sender.split(" ")[0] || "them"}, or pick a saved reply` : "What the team should know"} className={AREA} />
      {state.error && <p role="alert" className="mx-3 mb-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.8438rem] text-rose-800">{state.error}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-3 py-2">
        {mode === "reply" && !handled && (
          <label className="flex items-center gap-2 text-[0.8438rem] text-zinc-700"><input type="checkbox" name="handled" defaultChecked /> Mark as handled when sent</label>
        )}
        <span className="flex-1" />
        {mode === "reply" && body && <button type="button" className={BTN_OUTLINE} onClick={() => { setBody(""); setTemplate(""); }}>Clear</button>}
        <button type="submit" className={`${BTN_PRIMARY}`} disabled={pending || !body.trim()}>
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {mode === "reply" ? "Send reply" : "Save note"}
        </button>
      </div>
    </form>
  );
}
