"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BTN_OUTLINE, BTN_PRIMARY, INPUT, SELECT } from "@/components/cms/ui";
import { LOG_TONE } from "@/lib/workflows";
import {
  wfConfirmExhibitor, wfFindBusinesses, wfReplayExhibitor, wfRetry, wfSave, wfSaveSettings, wfSetAttendance, wfSetExhibitorStatus, wfSetShowGroup,
} from "@/app/cms/workflow-actions";

export function NewWorkflowButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className={BTN_PRIMARY} disabled={pending} onClick={() => start(async () => {
      const r = await wfSave(null, { name: "New workflow", mode: "event", steps: [] });
      if (r.ok) router.push(`/cms/workflows/${r.data}`);
    })}>{pending ? "Creating…" : "New workflow"}</button>
  );
}

export type RunRow = {
  id: string; status: string; step_index: number; started_at: string; updated_at: string; wake_at: string; note: string; run_key: string;
  member: { id: string; full_name: string } | null; company: { id: string; name: string } | null; event: { id: string; title: string } | null;
  workflow?: { id: string; name: string } | null;
  wf_step_log: { id: number; step_index: number; label: string; status: string; reason: string; at: string }[];
};

const RUN_LABEL: Record<string, string> = { waiting: "Waiting", done: "Done", stopped: "Stopped", failed: "Failed", cancelled: "Cancelled" };
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Runs, newest first; each opens to show every step with its time and reason. Failed runs can be retried. */
export function RunList({ runs }: { runs: RunRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  if (!runs.length) return <p className="rounded-2xl border border-zinc-200 bg-white px-4 py-6 text-center text-[0.875rem] text-zinc-500">No runs yet.</p>;
  return (
    <div className="flex flex-col gap-2">
      {err && <p className="text-[0.8438rem] text-rose-700">{err}</p>}
      {runs.map((r) => (
        <details key={r.id} className="rounded-xl border border-zinc-200 bg-white" open={r.status === "failed"}>
          <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[0.875rem]">
            <span className={`font-semibold ${LOG_TONE[r.status === "cancelled" ? "skipped" : r.status] ?? ""}`}>{RUN_LABEL[r.status] ?? r.status}</span>
            <span className="text-zinc-900">{r.member ? <Link className="hover:underline" href={`/cms/members/${r.member.id}`}>{r.member.full_name || "Member"}</Link> : "—"}</span>
            {r.company && <span className="text-zinc-600">{r.company.name}</span>}
            {r.event && <span className="text-zinc-600">{r.event.title}</span>}
            {r.workflow && <Link className="text-blue-700 hover:underline" href={`/cms/workflows/${r.workflow.id}`}>{r.workflow.name}</Link>}
            <span className="grow" />
            <span className="text-[0.8125rem] text-zinc-500">{r.status === "waiting" ? `Next step ${when(r.wake_at)}` : `Started ${when(r.started_at)}`}</span>
          </summary>
          <ol className="border-t border-zinc-100 px-4 py-3 text-[0.8438rem]">
            {[...r.wf_step_log].sort((a, b) => a.id - b.id).map((l) => (
              <li key={l.id} className="grid grid-cols-[6.5rem_1fr] gap-2 py-1">
                <span className="text-zinc-500">{when(l.at)}</span>
                <span><span className="whitespace-pre font-medium text-zinc-900">{l.label}</span> — <span className={LOG_TONE[l.status] ?? ""}>{l.reason}</span></span>
              </li>))}
            {r.status === "failed" && (
              <li className="pt-2"><button type="button" className={BTN_OUTLINE} disabled={pending} onClick={() => start(async () => { const x = await wfRetry(r.id); if (x.ok) router.refresh(); else setErr(x.error); })}>Retry from the step that failed</button></li>
            )}
          </ol>
        </details>
      ))}
    </div>
  );
}

export function WfSettingsForm({ senderEmail, emailOn, pushOn }: { senderEmail: string; emailOn: boolean; pushOn: boolean }) {
  const [s, setS] = useState({ senderEmail, email_on: emailOn, push_on: pushOn });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid max-w-xl gap-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await wfSaveSettings(s); setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error }); }); }}>
      <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">Messages come from (the team account’s email)
        <input type="email" className={INPUT} value={s.senderEmail} onChange={(e) => setS({ ...s, senderEmail: e.target.value })} placeholder="team@canadiansme.ca" /></label>
      <label className="flex items-center gap-2 text-[0.875rem] text-zinc-800"><input type="checkbox" checked={s.email_on} onChange={(e) => setS({ ...s, email_on: e.target.checked })} />Send email steps (turn on once email sending is set up; until then they are skipped and logged)</label>
      <label className="flex items-center gap-2 text-[0.875rem] text-zinc-800"><input type="checkbox" checked={s.push_on} onChange={(e) => setS({ ...s, push_on: e.target.checked })} />Also send notifications to the phone app (only to members who allow it)</label>
      <div><button className={BTN_PRIMARY} disabled={pending}>{pending ? "Saving…" : "Save settings"}</button></div>
      {msg && <p role="status" className={`text-[0.8438rem] ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
    </form>
  );
}

// ---------- the events team: exhibitors ----------
export function AddExhibitor({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; name: string; owner: string | null }[]>([]);
  const [co, setCo] = useState<{ id: string; name: string } | null>(null);
  const [contact, setContact] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-2">
      <input className={INPUT} placeholder="Find the business" value={q} onChange={(e) => { setQ(e.target.value); setCo(null); wfFindBusinesses(e.target.value).then(setHits); }} aria-label="Business" />
      {hits.length > 0 && !co && <div className="rounded-lg border border-zinc-200 bg-white">{hits.map((b) => <button key={b.id} type="button" className="block w-full px-3 py-1.5 text-left text-[0.8438rem] hover:bg-zinc-50" onClick={() => { setCo(b); setQ(b.name); setHits([]); }}>{b.name}{b.owner ? <span className="text-zinc-400"> · {b.owner}</span> : null}</button>)}</div>}
      <input className={INPUT} type="email" placeholder="Designated contact’s email (leave empty for the owner)" value={contact} onChange={(e) => setContact(e.target.value)} aria-label="Designated contact" />
      <button type="button" className={BTN_PRIMARY} disabled={!co || pending} onClick={() => start(async () => {
        const r = await wfConfirmExhibitor(eventId, co!.id, contact);
        setMsg(r.ok ? { ok: true, text: `${co!.name} is confirmed. Workflows for confirmed exhibitors start now.` } : { ok: false, text: r.error });
        if (r.ok) { setQ(""); setCo(null); setContact(""); router.refresh(); }
      })}>Confirm as exhibitor</button>
      {msg && <p role="status" className={`text-[0.8125rem] ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
    </div>
  );
}

export function ExhibitorActions({ eventId, companyId, status }: { eventId: string; companyId: string; status: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {status !== "confirmed" && <button type="button" className={`${BTN_OUTLINE} h-8 px-2.5`} disabled={pending} onClick={() => start(async () => { const r = await wfConfirmExhibitor(eventId, companyId, ""); setNote(r.ok ? "" : r.error); router.refresh(); })}>Confirm</button>}
      {status === "confirmed" && <button type="button" className={`${BTN_OUTLINE} h-8 px-2.5`} disabled={pending} title="Send the confirmation through the workflows again. Nobody gets a second welcome." onClick={() => start(async () => { const r = await wfReplayExhibitor(eventId, companyId); setNote(r.ok ? r.data : r.error); router.refresh(); })}>Replay confirmation</button>}
      {status !== "cancelled" && <button type="button" className={`${BTN_OUTLINE} h-8 px-2.5`} disabled={pending} onClick={() => start(async () => { const r = await wfSetExhibitorStatus(eventId, companyId, "cancelled"); setNote(r.ok ? "" : r.error); router.refresh(); })}>Cancel</button>}
      {note && <span className="text-[0.75rem] text-zinc-600">{note}</span>}
    </div>
  );
}

export function ShowGroupPicker({ eventId, groupId, groups }: { eventId: string; groupId: string | null; groups: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">This show’s exhibitor group
      <select className={SELECT} disabled={pending} value={groupId ?? ""} onChange={(e) => start(async () => { await wfSetShowGroup(eventId, e.target.value || null); router.refresh(); })}>
        <option value="">Not set</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select></label>
  );
}

export function AttendanceBox({ eventId, userId, attended }: { eventId: string; userId: string; attended: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(attended);
  const [pending, start] = useTransition();
  return (
    <input type="checkbox" aria-label="Attended" checked={on} disabled={pending}
      onChange={(e) => { const v = e.target.checked; setOn(v); start(async () => { const r = await wfSetAttendance(eventId, userId, v); if (!r.ok) setOn(!v); router.refresh(); }); }} />
  );
}
