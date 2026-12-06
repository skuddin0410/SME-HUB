"use client";

import { createContext, useContext, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, INPUT, SELECT } from "@/components/cms/ui";
import {
  CHECKS, DOW, PLACEHOLDERS, PROVINCES, ROLES, STATUS_LABEL, STEP_KINDS, TIMEZONES, TRIGGERS, summary,
  type Audience, type Workflow, type WfStep, type WfStatus,
} from "@/lib/workflows";
import { wfAudiencePreview, wfDuplicate, wfFindBusinesses, wfFindMembers, wfRunNow, wfSave, wfSetStatus, wfTest, type BulkPreview, type TestLine } from "@/app/cms/workflow-actions";

type Opt = { id: string; name: string };
type Props = {
  wf: Workflow;
  groups: Opt[];
  events: { id: string; title: string; starts_at: string | null; type: string }[];
  courses: { id: string; title: string; badge_name: string }[];
  tags: string[];
  industries: string[];
  /** Member Recognition (Dec 5) */
  rec?: RecOpts;
};

const LBL = "grid gap-1 text-[0.8125rem] font-medium text-zinc-700";
const AREA = "min-h-[5.5rem] rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[0.875rem] text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15";
const SEC = "rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5";
const NUM = "inline-grid h-6 w-6 place-items-center rounded-full bg-zinc-900 text-[0.75rem] font-bold text-white";

function blank(k: WfStep["k"]): WfStep {
  switch (k) {
    case "delay": return { k, days: 3 };
    case "delay_until": return { k, ref: "event_start", hours: -24 };
    case "check": return { k, test: "biz_incomplete" };
    case "if": return { k, test: "attended", then: [], else: [] };
    case "message": return { k, text: "Hi {{first_name|there}}, " };
    case "notify": return { k, text: "", href: "/feed" };
    case "email": return { k, subject: "", text: "Hi {{first_name|there}}, " };
    case "tag_add": case "tag_remove": return { k, tag: "" };
    case "group_add": return { k, group: "show_group" };
    case "badge": return { k, from: "fixed", badge: "" };
    case "flag_moderation": return { k, text: "A post has been reported by several members and needs review." };
    case "close_comments": return { k };
    case "award_points": return { k, points: 10, reason: "" };
    case "thank_you": return { k, text: "Hi {{first_name|there}}, thank you for helping other owners in SMB Circle. " };
    case "event_invite": return { k, event: "", text: "" };
    case "course_access": return { k, course: "" };
    case "discount": return { k, discount: "" };
  }
}

/** Options the Member Recognition reward steps need (events, discounts, level names). */
export type RecOpts = { events: { id: string; title: string }[]; discounts: { key: string; label: string }[]; levels: { level: number; name: string }[] };
const RecCtx = createContext<RecOpts>({ events: [], discounts: [], levels: [] });

/** Admin → Workflows → one workflow: start, only if, then do this; a summary; test, run and history. */
export function WorkflowEditor({ wf, groups, events, courses, tags, industries, rec = { events: [], discounts: [], levels: [] } }: Props) {
  const router = useRouter();
  const [w, setW] = useState<Workflow>(wf);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [aud, setAud] = useState<{ count: number; sample: { id: string; name: string; business: string | null }[] } | null>(null);
  const names = useMemo(() => ({
    groups: Object.fromEntries(groups.map((g) => [g.id, g.name])),
    events: Object.fromEntries(events.map((e) => [e.id, e.title])),
    courses: Object.fromEntries(courses.map((c) => [c.id, c.title])),
  }), [groups, events, courses]);
  const set = (patch: Partial<Workflow>) => { setW((x) => ({ ...x, ...patch })); setDirty(true); };
  const setAudience = (patch: Partial<Audience>) => set({ audience: Object.fromEntries(Object.entries({ ...w.audience, ...patch }).filter(([, v]) => v !== "" && v !== undefined && v !== null && v !== false)) as Audience });
  const locked = w.status === "archived";

  // the audience count, refreshed as filters change
  useEffect(() => {
    if (w.mode === "event" && !Object.keys(w.audience).length) { setAud(null); return; }
    const t = setTimeout(() => { wfAudiencePreview(w.audience as Record<string, unknown>).then((r) => setAud(r.ok ? r.data : null)); }, 400);
    return () => clearTimeout(t);
  }, [w.audience, w.mode]);

  const payload = () => ({ name: w.name, description: w.description, mode: w.mode, trigger: w.mode === "event" ? w.trigger : "", trigger_cfg: w.trigger_cfg, audience: w.audience, schedule: w.mode === "schedule" ? w.schedule : {}, steps: w.steps, settings: w.settings });
  const save = (then?: () => Promise<void>) => start(async () => {
    const r = await wfSave(w.id, payload());
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setDirty(false); setMsg({ ok: true, text: "Saved." });
    if (then) await then(); else router.refresh();
  });
  const status = (s: WfStatus) => save(async () => {
    const r = await wfSetStatus(w.id, s);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setW((x) => ({ ...x, status: s })); setMsg({ ok: true, text: s === "active" ? "Turned on. It runs from now." : `Now ${STATUS_LABEL[s].toLowerCase()}.` }); router.refresh();
  });

  const text = summary(w, names);

  return (
    <RecCtx.Provider value={rec}>
    <div className="flex max-w-3xl flex-col gap-4">
      {/* status bar */}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-[0.75rem] font-bold ${w.status === "active" ? "bg-emerald-50 text-emerald-700" : w.status === "paused" ? "bg-amber-50 text-amber-800" : "bg-zinc-100 text-zinc-700"}`}>{STATUS_LABEL[w.status]}</span>
        <span className="grow" />
        {w.status !== "active" && w.status !== "archived" && <button type="button" className={BTN_PRIMARY} disabled={pending} onClick={() => { if (confirm(`Turn on “${w.name}”?\n\n${text}`)) status("active"); }}>Turn on</button>}
        {w.status === "active" && <button type="button" className={BTN_OUTLINE} disabled={pending} onClick={() => status("paused")}>Pause</button>}
        {w.status === "archived" ? <button type="button" className={BTN_OUTLINE} disabled={pending} onClick={() => status("draft")}>Restore as draft</button>
          : <button type="button" className={BTN_OUTLINE} disabled={pending} onClick={() => { if (confirm("Archive this workflow? Runs that are waiting stop.")) status("archived"); }}>Archive</button>}
        <button type="button" className={BTN_OUTLINE} disabled={pending} onClick={() => start(async () => { const r = await wfDuplicate(w.id); if (r.ok) router.push(`/cms/workflows/${r.data}`); else setMsg({ ok: false, text: r.error }); })}>Duplicate</button>
        <button type="button" className={BTN_PRIMARY} disabled={pending || !dirty || locked} onClick={() => save()}>{pending ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
      </div>
      {msg && <p role="status" className={`text-[0.8438rem] ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}

      <fieldset disabled={locked} className="contents">
        <section className={SEC}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={LBL}>Name<input className={INPUT} value={w.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} /></label>
            <label className={LBL}>What it is for<input className={INPUT} value={w.description} onChange={(e) => set({ description: e.target.value })} maxLength={600} /></label>
          </div>
        </section>

        {/* 1. start */}
        <section className={SEC}>
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-zinc-900"><span className={NUM}>1</span>How it starts</h3>
          <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="How it starts">
            {([["event", "When something happens"], ["audience", "Run now for an audience"], ["schedule", "On a schedule"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={w.mode === k} onClick={() => set({ mode: k })}
                className={`rounded-full border px-3 py-1.5 text-[0.8438rem] font-semibold ${w.mode === k ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700"}`}>{l}</button>))}
          </div>
          {w.mode === "event" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={LBL}>When
                <select className={SELECT} value={w.trigger} onChange={(e) => set({ trigger: e.target.value as Workflow["trigger"] })}>
                  <option value="">Choose…</option>{TRIGGERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select></label>
              {w.trigger === "tag_added" && <label className={LBL}>Tag<input className={INPUT} list="wf-tags" value={w.trigger_cfg.tag ?? ""} onChange={(e) => set({ trigger_cfg: { ...w.trigger_cfg, tag: e.target.value.toLowerCase() } })} placeholder="for example: exhibitor" /></label>}
              {(w.trigger === "exhibitor_confirmed" || w.trigger === "event_registered" || w.trigger === "attendance_confirmed") && (
                <label className={LBL}>{w.trigger === "exhibitor_confirmed" ? "Show" : "Event"}
                  <select className={SELECT} value={w.trigger_cfg.event_id ?? ""} onChange={(e) => set({ trigger_cfg: { ...w.trigger_cfg, event_id: e.target.value || undefined } })}>
                    <option value="">{w.trigger === "exhibitor_confirmed" ? "Any show" : "Any event"}</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                  </select></label>)}
              {w.trigger === "event_registered" && (
                <label className={LBL}>Kind of event
                  <select className={SELECT} value={w.trigger_cfg.event_type ?? ""} onChange={(e) => set({ trigger_cfg: { ...w.trigger_cfg, event_type: e.target.value || undefined } })}>
                    <option value="">Any kind</option>{["Webinar", "Workshop", "Networking", "Live Q&A", "Conference"].map((t) => <option key={t}>{t}</option>)}
                  </select></label>)}
              {w.trigger === "course_completed" && (
                <label className={LBL}>Course
                  <select className={SELECT} value={w.trigger_cfg.course_id ?? ""} onChange={(e) => set({ trigger_cfg: { ...w.trigger_cfg, course_id: e.target.value || undefined } })}>
                    <option value="">Any course</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}{c.badge_name ? ` (badge: ${c.badge_name})` : ""}</option>)}
                  </select></label>)}
              {w.trigger === "level_reached" && (
                <label className={LBL}>Level
                  <select className={SELECT} value={w.trigger_cfg.level ?? ""} onChange={(e) => set({ trigger_cfg: { ...w.trigger_cfg, level: e.target.value || undefined } })}>
                    <option value="">Any new level</option>{rec.levels.filter((l) => l.level > 1).map((l) => <option key={l.level} value={String(l.level)}>Level {l.level}: {l.name}</option>)}
                  </select></label>)}
              {w.trigger === "reports_reached" && (
                <label className={LBL}>Different members reporting it
                  <input type="number" min={2} max={50} className={INPUT} value={w.trigger_cfg.threshold ?? 3} onChange={(e) => set({ trigger_cfg: { ...w.trigger_cfg, threshold: Math.max(2, Number(e.target.value) || 3) } })} /></label>)}
            </div>
          )}
          {w.mode === "audience" && <p className="text-[0.8438rem] text-zinc-600">Choose the audience below, then use <strong>Run now</strong>. You’ll see the count, the message and any access changes before anything happens. People already handled are skipped.</p>}
          {w.mode === "schedule" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={LBL}>How often
                <select className={SELECT} value={w.schedule.kind ?? ""} onChange={(e) => set({ schedule: { ...w.schedule, kind: (e.target.value || undefined) as Workflow["schedule"]["kind"] } })}>
                  <option value="">Choose…</option><option value="once">Once</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option>
                </select></label>
              {w.schedule.kind === "once" && <label className={LBL}>Date<input type="date" className={INPUT} value={w.schedule.date ?? ""} onChange={(e) => set({ schedule: { ...w.schedule, date: e.target.value } })} /></label>}
              {w.schedule.kind === "weekly" && <label className={LBL}>Day<select className={SELECT} value={w.schedule.dow ?? 1} onChange={(e) => set({ schedule: { ...w.schedule, dow: Number(e.target.value) } })}>{DOW.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
              {w.schedule.kind === "monthly" && <label className={LBL}>Day of the month<input type="number" min={1} max={28} className={INPUT} value={w.schedule.day ?? 1} onChange={(e) => set({ schedule: { ...w.schedule, day: Math.min(28, Math.max(1, Number(e.target.value) || 1)) } })} /></label>}
              <label className={LBL}>Time<input type="time" className={INPUT} value={w.schedule.time ?? "09:00"} onChange={(e) => set({ schedule: { ...w.schedule, time: e.target.value } })} /></label>
              <label className={LBL}>Time zone<select className={SELECT} value={w.schedule.tz ?? "America/Toronto"} onChange={(e) => set({ schedule: { ...w.schedule, tz: e.target.value } })}>{TIMEZONES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="flex items-center gap-2 text-[0.8438rem] text-zinc-700 sm:col-span-3"><input type="checkbox" checked={!!w.schedule.include_processed} onChange={(e) => set({ schedule: { ...w.schedule, include_processed: e.target.checked } })} />Include people it already ran for (otherwise each person is handled once)</label>
              {w.status === "active" && w.next_run_at && !dirty && <p className="text-[0.8125rem] text-zinc-600 sm:col-span-3">Next run: <strong>{new Date(w.next_run_at).toLocaleString("en-CA", { timeZone: w.schedule.tz || "America/Toronto", dateStyle: "full", timeStyle: "short" })}</strong></p>}
              {(w.status !== "active" || dirty) && <p className="text-[0.8125rem] text-zinc-500 sm:col-span-3">The next run date shows here once it’s saved and turned on.</p>}
            </div>
          )}
        </section>

        {/* 2. only if */}
        <section className={SEC}>
          <h3 className="mb-1 flex items-center gap-2 font-semibold text-zinc-900"><span className={NUM}>2</span>Only if</h3>
          <p className="mb-3 text-[0.8125rem] text-zinc-500">Leave everything empty to include everyone. Checked when it starts and again after every wait.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={LBL}>Show exhibitors (business contacts)
              <select className={SELECT} value={w.audience.exhibitors_of ?? ""} onChange={(e) => setAudience({ exhibitors_of: e.target.value || undefined })}>
                <option value="">—</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
            <label className={LBL}>Province<select className={SELECT} value={w.audience.province ?? ""} onChange={(e) => setAudience({ province: e.target.value || undefined })}><option value="">Any</option>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className={LBL}>Industry<select className={SELECT} value={w.audience.industry ?? ""} onChange={(e) => setAudience({ industry: e.target.value || undefined })}><option value="">Any</option>{industries.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className={LBL}>Member role<select className={SELECT} value={w.audience.role ?? ""} onChange={(e) => setAudience({ role: e.target.value || undefined })}><option value="">Any</option>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className={LBL}>Has tag<input className={INPUT} list="wf-tags" value={w.audience.tag ?? ""} onChange={(e) => setAudience({ tag: e.target.value.toLowerCase() || undefined })} /></label>
            <label className={LBL}>In group<select className={SELECT} value={w.audience.group_id ?? ""} onChange={(e) => setAudience({ group_id: e.target.value || undefined })}><option value="">Any</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
            <label className={LBL}>Not active for (days)<input type="number" min={1} className={INPUT} value={w.audience.inactive_days ?? ""} onChange={(e) => setAudience({ inactive_days: Number(e.target.value) || undefined })} /></label>
            <label className={LBL}>Active in the last (days)<input type="number" min={1} className={INPUT} value={w.audience.active_days ?? ""} onChange={(e) => setAudience({ active_days: Number(e.target.value) || undefined })} /></label>
            <label className={LBL}>Registered for<select className={SELECT} value={w.audience.event_id ?? ""} onChange={(e) => setAudience({ event_id: e.target.value || undefined })}><option value="">—</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
            <label className={LBL}>Course<select className={SELECT} value={w.audience.course_id ?? ""} onChange={(e) => setAudience({ course_id: e.target.value || undefined })}><option value="">—</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
            {w.audience.course_id && <label className={LBL}>Course progress<select className={SELECT} value={w.audience.course ?? "enrolled"} onChange={(e) => setAudience({ course: e.target.value as Audience["course"] })}><option value="enrolled">Enrolled</option><option value="not_completed">Enrolled, not finished</option><option value="completed">Completed</option></select></label>}
            {rec.levels.length > 0 && <label className={LBL}>Recognition level at least<select className={SELECT} value={w.audience.min_level ?? ""} onChange={(e) => setAudience({ min_level: Number(e.target.value) || undefined })}><option value="">Any level</option>{rec.levels.filter((l) => l.level > 1).map((l) => <option key={l.level} value={l.level}>{l.level}: {l.name}</option>)}</select></label>}
            <label className={LBL}>Paid membership ends within (days)<input type="number" min={1} className={INPUT} value={w.audience.expiring_days ?? ""} onChange={(e) => setAudience({ expiring_days: Number(e.target.value) || undefined })} /></label>
            <label className="flex items-center gap-2 self-end pb-2 text-[0.8438rem] text-zinc-700"><input type="checkbox" checked={!!w.audience.per_company} onChange={(e) => setAudience({ per_company: e.target.checked || undefined })} />One contact per business</label>
            <label className={LBL}>Not more than once every (days)<input type="number" min={1} className={INPUT} value={w.settings.cooldown_days ?? ""} onChange={(e) => set({ settings: { ...w.settings, cooldown_days: Number(e.target.value) || undefined } })} /></label>
          </div>
          <datalist id="wf-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
          {aud && (
            <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-[0.8438rem] text-zinc-700">
              <strong>{aud.count.toLocaleString("en-CA")}</strong> {aud.count === 1 ? "person matches" : "people match"} right now{aud.sample.length ? `, for example: ${aud.sample.map((s) => s.name + (s.business ? ` (${s.business})` : "")).join(", ")}` : ""}.
            </p>
          )}
        </section>

        {/* 3. then */}
        <section className={SEC}>
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-zinc-900"><span className={NUM}>3</span>Then do this</h3>
          <StepList steps={w.steps} onChange={(steps) => set({ steps })} groups={groups} courses={courses} top />
          <p className="mt-3 text-[0.75rem] text-zinc-500">In messages you can use {PLACEHOLDERS.map((p) => `{{${p}}}`).join(", ")}. The word after the bar is used when a field is empty.</p>
        </section>
      </fieldset>

      <section className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-[0.875rem] leading-relaxed text-zinc-800">
        <p className="mb-1 text-[0.75rem] font-bold uppercase tracking-wider text-blue-800">In plain English</p>{text}
      </section>

      <TestPanel id={w.id} dirty={dirty} events={events} courses={courses} />
      {w.mode === "audience" && <RunNowPanel id={w.id} dirty={dirty} active={w.status === "active"} />}
    </div>
    </RecCtx.Provider>
  );
}

function StepList({ steps, onChange, groups, courses, top }: { steps: WfStep[]; onChange: (s: WfStep[]) => void; groups: Opt[]; courses: { id: string; title: string; badge_name: string }[]; top?: boolean }) {
  const [adding, setAdding] = useState(false);
  const kinds = STEP_KINDS.filter(([k]) => top || !["delay", "delay_until", "if"].includes(k));
  const put = (i: number, s: WfStep) => onChange(steps.map((x, j) => (j === i ? s : x)));
  const move = (i: number, d: number) => { const a = [...steps]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); onChange(a); };
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((s, i) => (
        <li key={i} className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[0.75rem] font-bold text-zinc-400">{i + 1}</span>
            <strong className="grow text-[0.875rem] text-zinc-900">{STEP_KINDS.find(([k]) => k === s.k)?.[1]}</strong>
            <button type="button" aria-label="Move up" disabled={i === 0} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" aria-label="Move down" disabled={i === steps.length - 1} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button>
            <button type="button" aria-label="Remove this step" className="rounded p-1 text-rose-600 hover:bg-rose-50" onClick={() => onChange(steps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
          </div>
          <StepFields s={s} put={(x) => put(i, x)} groups={groups} courses={courses} />
        </li>
      ))}
      <li>
        {adding ? (
          <div className="grid gap-1.5 rounded-xl border border-dashed border-zinc-300 p-2 sm:grid-cols-2">
            {kinds.map(([k, l, hint]) => (
              <button key={k} type="button" className="rounded-lg px-3 py-2 text-left hover:bg-zinc-100" onClick={() => { onChange([...steps, blank(k)]); setAdding(false); }}>
                <span className="block text-[0.8438rem] font-semibold text-zinc-900">{l}</span>{hint && <span className="block text-[0.75rem] text-zinc-500">{hint}</span>}
              </button>))}
            <button type="button" className="rounded-lg px-3 py-2 text-left text-[0.8438rem] text-zinc-500 hover:bg-zinc-100" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        ) : <button type="button" className={`${BTN_OUTLINE} h-8`} onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Add a step</button>}
      </li>
    </ol>
  );
}

function CheckPicker({ s, put }: { s: { test: string; days?: number; tag?: string }; put: (x: { test: string; days?: number; tag?: string; title?: string }) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <select className={SELECT} value={s.test} onChange={(e) => put({ ...s, test: e.target.value, title: CHECKS.find(([k]) => k === e.target.value)?.[1] })} aria-label="Condition">
        {CHECKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {s.test === "has_tag" && <input className={INPUT} placeholder="tag" value={s.tag ?? ""} onChange={(e) => put({ ...s, tag: e.target.value.toLowerCase() })} aria-label="Tag" />}
      {(s.test === "still_inactive" || s.test === "still_expiring") && <label className="flex items-center gap-1 text-[0.8125rem] text-zinc-600">days<input type="number" min={1} className={`${INPUT} w-20`} value={s.days ?? (s.test === "still_inactive" ? 30 : 7)} onChange={(e) => put({ ...s, days: Number(e.target.value) || undefined })} /></label>}
    </div>
  );
}

function StepFields({ s, put, groups, courses }: { s: WfStep; put: (s: WfStep) => void; groups: Opt[]; courses: { id: string; title: string; badge_name: string }[] }) {
  switch (s.k) {
    case "delay":
      return <div className="flex flex-wrap items-center gap-2 text-[0.8438rem]"><input type="number" min={0} className={`${INPUT} w-20`} value={s.days ?? 0} onChange={(e) => put({ ...s, days: Math.max(0, Number(e.target.value) || 0) })} aria-label="Days" />days<input type="number" min={0} max={23} className={`${INPUT} w-20`} value={s.hours ?? 0} onChange={(e) => put({ ...s, hours: Math.max(0, Number(e.target.value) || 0) })} aria-label="Hours" />hours<span className="text-zinc-500">· then it checks the person still qualifies</span></div>;
    case "delay_until":
      return <div className="flex flex-wrap items-center gap-2 text-[0.8438rem]">
        <input type="number" min={0} className={`${INPUT} w-20`} value={Math.abs(s.hours ?? 0)} onChange={(e) => put({ ...s, hours: (s.hours ?? 0) < 0 ? -Math.abs(Number(e.target.value) || 0) : Math.abs(Number(e.target.value) || 0) })} aria-label="Hours" />hours
        <select className={SELECT} value={(s.hours ?? 0) < 0 ? "before" : "after"} onChange={(e) => put({ ...s, hours: e.target.value === "before" ? -Math.abs(s.hours ?? 0) : Math.abs(s.hours ?? 0) })} aria-label="Before or after"><option value="before">before</option><option value="after">after</option></select>
        <select className={SELECT} value={s.ref} onChange={(e) => put({ ...s, ref: e.target.value as "event_start" })} aria-label="Moment"><option value="event_start">the event starts</option><option value="event_end">the event ends</option><option value="renewal">the membership renews</option></select>
      </div>;
    case "check":
      return <CheckPicker s={s} put={(x) => put({ ...s, ...x, k: "check" })} />;
    case "if":
      return <div className="flex flex-col gap-2">
        <CheckPicker s={s} put={(x) => put({ ...s, ...x, k: "if" })} />
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-emerald-200 bg-white p-2"><p className="mb-1 text-[0.75rem] font-bold text-emerald-700">If yes</p><StepList steps={s.then} onChange={(then) => put({ ...s, then })} groups={groups} courses={courses} /></div>
          <div className="rounded-lg border border-zinc-200 bg-white p-2"><p className="mb-1 text-[0.75rem] font-bold text-zinc-600">Otherwise</p><StepList steps={s.else} onChange={(els) => put({ ...s, else: els })} groups={groups} courses={courses} /></div>
        </div>
      </div>;
    case "message":
      return <textarea className={`${AREA} w-full`} value={s.text} onChange={(e) => put({ ...s, text: e.target.value })} maxLength={4000} aria-label="Message" />;
    case "notify":
      return <div className="grid gap-2"><textarea className={`${AREA} w-full`} value={s.text} onChange={(e) => put({ ...s, text: e.target.value })} maxLength={200} aria-label="Notification text" />
        <input className={INPUT} placeholder="Opens (a page on the site, for example /events)" value={s.href ?? ""} onChange={(e) => put({ ...s, href: e.target.value })} aria-label="Link" /></div>;
    case "email":
      return <div className="grid gap-2"><input className={INPUT} placeholder="Subject" value={s.subject} onChange={(e) => put({ ...s, subject: e.target.value })} maxLength={160} aria-label="Subject" />
        <textarea className={`${AREA} w-full`} value={s.text} onChange={(e) => put({ ...s, text: e.target.value })} maxLength={6000} aria-label="Email text" />
        <label className="flex items-center gap-2 text-[0.8125rem] text-zinc-600"><input type="checkbox" checked={!!s.marketing} onChange={(e) => put({ ...s, marketing: e.target.checked })} />Community email (skipped for people who turned community emails off)</label></div>;
    case "tag_add": case "tag_remove":
      return <input className={INPUT} list="wf-tags" placeholder="tag" value={s.tag} onChange={(e) => put({ ...s, tag: e.target.value.toLowerCase() })} aria-label="Tag" />;
    case "group_add":
      return <select className={SELECT} value={s.group} onChange={(e) => put({ ...s, group: e.target.value })} aria-label="Group"><option value="show_group">The show’s exhibitor group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>;
    case "badge":
      return <div className="flex flex-wrap gap-2"><select className={SELECT} value={s.from ?? "fixed"} onChange={(e) => put({ ...s, from: e.target.value as "fixed" })} aria-label="Which badge"><option value="course">The completed course’s badge</option><option value="fixed">A badge I name</option></select>
        {s.from !== "course" && <input className={INPUT} placeholder="Badge name" value={s.badge ?? ""} onChange={(e) => put({ ...s, badge: e.target.value })} maxLength={60} aria-label="Badge name" />}
        {s.from === "course" && <span className="self-center text-[0.75rem] text-zinc-500">Courses with a badge: {courses.filter((c) => c.badge_name).map((c) => c.title).join(", ") || "none yet"}</span>}</div>;
    case "flag_moderation":
      return <input className={INPUT} value={s.text ?? ""} onChange={(e) => put({ ...s, text: e.target.value })} maxLength={200} aria-label="Note to moderators" />;
    case "close_comments":
      return <p className="text-[0.8125rem] text-zinc-600">Replies are closed until a moderator reviews the post and opens them again.</p>;
    default:
      return <RewardFields s={s} put={put} courses={courses} />;
  }
}

function RewardFields({ s, put, courses }: { s: WfStep; put: (s: WfStep) => void; courses: { id: string; title: string }[] }) {
  const rec = useContext(RecCtx);
  switch (s.k) {
    case "award_points":
      return <div className="flex flex-wrap items-center gap-2 text-[0.8438rem]"><input type="number" min={-1000} max={1000} className={`${INPUT} w-24`} value={s.points} onChange={(e) => put({ ...s, points: Math.trunc(Number(e.target.value) || 0) })} aria-label="Points" />points
        <input className={`${INPUT} min-w-[14rem] flex-1`} placeholder="Reason the member sees, e.g. Course graduate" value={s.reason ?? ""} maxLength={300} onChange={(e) => put({ ...s, reason: e.target.value })} aria-label="Reason" /></div>;
    case "thank_you":
      return <textarea className={`${AREA} w-full`} value={s.text} onChange={(e) => put({ ...s, text: e.target.value })} maxLength={1000} aria-label="Thank-you text" />;
    case "event_invite":
      return <div className="grid gap-2"><select className={SELECT} value={s.event} onChange={(e) => put({ ...s, event: e.target.value })} aria-label="Event"><option value="">Choose the event…</option>{rec.events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select>
        <textarea className={`${AREA} w-full`} placeholder="A short note with the invitation (optional)" value={s.text ?? ""} onChange={(e) => put({ ...s, text: e.target.value })} maxLength={1000} aria-label="Invitation note" /></div>;
    case "course_access":
      return <select className={SELECT} value={s.course} onChange={(e) => put({ ...s, course: e.target.value })} aria-label="Course"><option value="">Choose the course…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>;
    case "discount":
      return <select className={SELECT} value={s.discount} onChange={(e) => put({ ...s, discount: e.target.value })} aria-label="Discount"><option value="">{rec.discounts.length ? "Choose the discount…" : "Add discounts in Admin → Member Recognition first"}</option>{rec.discounts.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select>;
    default:
      return null;
  }
}

function TestPanel({ id, dirty, events, courses }: { id: string; dirty: boolean; events: { id: string; title: string }[]; courses: { id: string; title: string }[] }) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string; email: string }[]>([]);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const [bq, setBq] = useState("");
  const [biz, setBiz] = useState<{ id: string; name: string }[]>([]);
  const [co, setCo] = useState<{ id: string; name: string } | null>(null);
  const [ev, setEv] = useState(""); const [cr, setCr] = useState("");
  const [out, setOut] = useState<TestLine[] | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className={SEC}>
      <h3 className="mb-1 font-semibold text-zinc-900">Test this workflow</h3>
      <p className="mb-3 text-[0.8125rem] text-zinc-500">Shows what each step would do for one person, using today’s data. Nobody is contacted and nothing changes.{dirty ? " Save first to test your latest changes." : ""}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1">
          <input className={INPUT} placeholder="Find a member by name or email" value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value.length > 1) wfFindMembers(e.target.value).then(setPeople); }} aria-label="Member to test with" />
          {people.length > 0 && !who && <div className="rounded-lg border border-zinc-200 bg-white">{people.map((p) => <button key={p.id} type="button" className="block w-full px-3 py-1.5 text-left text-[0.8438rem] hover:bg-zinc-50" onClick={() => { setWho(p); setPeople([]); }}>{p.name} <span className="text-zinc-400">{p.email}</span></button>)}</div>}
          {who && <p className="text-[0.8438rem]">Testing with <strong>{who.name}</strong> <button type="button" className="text-blue-700 underline" onClick={() => { setWho(null); setQ(""); }}>change</button></p>}
        </div>
        <div className="grid gap-1">
          <input className={INPUT} placeholder="Business (optional)" value={bq} onChange={(e) => { setBq(e.target.value); wfFindBusinesses(e.target.value).then(setBiz); }} aria-label="Business to test with" />
          {biz.length > 0 && !co && <div className="rounded-lg border border-zinc-200 bg-white">{biz.map((b) => <button key={b.id} type="button" className="block w-full px-3 py-1.5 text-left text-[0.8438rem] hover:bg-zinc-50" onClick={() => { setCo(b); setBiz([]); }}>{b.name}</button>)}</div>}
          {co && <p className="text-[0.8438rem]">Business: <strong>{co.name}</strong> <button type="button" className="text-blue-700 underline" onClick={() => { setCo(null); setBq(""); }}>change</button></p>}
        </div>
        <select className={SELECT} value={ev} onChange={(e) => setEv(e.target.value)} aria-label="Event to test with"><option value="">Event or show (optional)</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select>
        <select className={SELECT} value={cr} onChange={(e) => setCr(e.target.value)} aria-label="Course to test with"><option value="">Course (optional)</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
      </div>
      <button type="button" className={`${BTN_OUTLINE} mt-3`} disabled={!who || pending} onClick={() => start(async () => { setErr(""); const r = await wfTest(id, who!.id, co?.id ?? null, ev || null, cr || null); if (r.ok) setOut(r.data); else setErr(r.error); })}>{pending ? "Testing…" : "Show what would happen"}</button>
      {err && <p className="mt-2 text-[0.8438rem] text-rose-700">{err}</p>}
      {out && <ol className="mt-3 flex flex-col gap-1.5 text-[0.8438rem]">{out.map((l, i) => (
        <li key={i} className="rounded-lg bg-zinc-50 px-3 py-2"><strong className="whitespace-pre text-zinc-900">{l.label}</strong> — <span className={l.status === "stopped" || l.status === "failed" ? "text-amber-800" : "text-zinc-700"}>{l.reason}</span></li>))}</ol>}
    </section>
  );
}

function RunNowPanel({ id, dirty, active }: { id: string; dirty: boolean; active: boolean }) {
  const [p, setP] = useState<BulkPreview | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className={SEC}>
      <h3 className="mb-1 font-semibold text-zinc-900">Run now</h3>
      <p className="mb-3 text-[0.8125rem] text-zinc-500">First see who it reaches and exactly what they get. People it already ran for are skipped.</p>
      <button type="button" className={BTN_OUTLINE} disabled={dirty || pending} onClick={() => start(async () => { setErr(""); const r = await wfRunNow(id, false); if (r.ok) setP(r.data); else setErr(r.error); })}>Preview the run</button>
      {p && (
        <div className="mt-3 grid gap-2 rounded-xl border border-zinc-200 p-3 text-[0.8438rem]">
          <p><strong>{p.count}</strong> {p.count === 1 ? "person" : "people"}{p.sample.length ? `, for example ${p.sample.join(", ")}` : ""}.</p>
          {p.messages.map((m, i) => <p key={i} className="rounded-lg bg-zinc-50 px-3 py-2"><strong>{m.label}{m.subject ? `: ${m.subject}` : ""}</strong><br />{m.text}</p>)}
          {p.access.length > 0 && <p><strong>Access changes:</strong> {p.access.join("; ")}</p>}
          {!active && <p className="text-amber-800">Turn the workflow on before a live run.</p>}
          <button type="button" className={BTN_DANGER} disabled={!active || pending || p.count === 0} onClick={() => { if (confirm(`Run it now for ${p.count} ${p.count === 1 ? "person" : "people"}?`)) start(async () => { const r = await wfRunNow(id, true); if (r.ok) setDone(`Started for ${r.data.started} ${r.data.started === 1 ? "person" : "people"}.`); else setErr(r.error); }); }}>Run it for {p.count} {p.count === 1 ? "person" : "people"}</button>
        </div>
      )}
      {done && <p role="status" className="mt-2 text-[0.8438rem] text-emerald-700">{done}</p>}
      {err && <p className="mt-2 text-[0.8438rem] text-rose-700">{err}</p>}
    </section>
  );
}
