"use client";

import { startTransition, useActionState } from "react";
import { cmsSaveReply, type InboxState } from "@/app/cms/inbox-actions";
import { SaveBar } from "@/components/cms/editor-kit";
import { INPUT, SELECT } from "@/components/cms/ui";

const LABEL = "grid gap-1 text-[0.8125rem] font-semibold text-zinc-700";

/** CMS Phase 6b (Dec 9, SK): one saved reply, with the names that are filled in when it is used. */
export function SavedReplyForm({ id, start, topics }: { id: string | null; start: { title: string; topic: string; body: string }; topics: [string, string][] }) {
  const [state, action, pending] = useActionState<InboxState, FormData>(cmsSaveReply.bind(null, id), {});
  const f = state.fields ?? {};
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="grid gap-3">
      {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={LABEL}>Name
          <input name="title" defaultValue={start.title} maxLength={80} placeholder="For example: Sign-in code didn't arrive" className={`${INPUT} font-normal`} />
          {f.title && <span className="font-normal text-rose-700">{f.title}</span>}
        </label>
        <label className={LABEL}>Topic
          <select name="topic" defaultValue={start.topic} className={`${SELECT} font-normal`}>
            <option value="">Any topic</option>
            {topics.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className={LABEL}>Reply
        <textarea name="body" defaultValue={start.body} rows={12} maxLength={4000}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[0.875rem] font-normal leading-relaxed text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15" />
        {f.body && <span className="font-normal text-rose-700">{f.body}</span>}
      </label>
      <p className="text-[0.8125rem] text-zinc-500">
        <code className="rounded bg-amber-100 px-1 text-amber-900">{"{first name}"}</code> and <code className="rounded bg-amber-100 px-1 text-amber-900">{"{my first name}"}</code> are filled in when you use it. You can still edit before sending.
      </p>
      <SaveBar label={id === null ? "Add saved reply" : "Save"} pending={pending} />
    </form>
  );
}
