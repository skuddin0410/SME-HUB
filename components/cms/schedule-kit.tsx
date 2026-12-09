"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { cmsReschedulePost, cmsSchedulePost, type ScheduleState } from "@/app/cms/schedule-actions";
import { goesOut, POST_MAX, scheduleDays, scheduleTimes } from "@/lib/cms-schedule";
import { zonedToUtc } from "@/lib/events";
import { BTN_PRIMARY, Card, INPUT, SELECT } from "@/components/cms/ui";

const label12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

/** A day (from today, Toronto) and a half-hour time. Earlier days aren't offered; on today, only times still ahead. */
function WhenPicker({ nowIso, date, time, onChange }: { nowIso: string; date: string; time: string; onChange: (d: string, t: string) => void }) {
  const days = useMemo(() => scheduleDays(nowIso, 28), [nowIso]);
  const times = useMemo(() => scheduleTimes(date, nowIso), [date, nowIso]);
  // the grid starts on the Monday of this week, so the weekday columns line up; earlier days show greyed out
  const lead = (["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(days[0].label) + 7) % 7;
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
      <div>
        <p className="mb-1 text-[0.8125rem] font-semibold text-zinc-700">Day</p>
        <div role="radiogroup" aria-label="Day" className="grid grid-cols-7 gap-1 text-center text-[0.8125rem]">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="py-1 font-semibold text-zinc-400">{d}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
          {days.map((d) => (
            <button key={d.date} type="button" role="radio" aria-checked={d.date === date} aria-label={`${d.label}, ${d.month} ${d.day}${d.today ? ", today" : ""}`}
              onClick={() => { const ts = scheduleTimes(d.date, nowIso); onChange(d.date, ts.includes(time) ? time : ts[0] ?? ""); }}
              disabled={scheduleTimes(d.date, nowIso).length === 0}
              className={`rounded-md py-1.5 disabled:text-zinc-300 ${d.date === date ? "bg-zinc-900 font-bold text-white" : d.today ? "ring-1 ring-blue-600" : "hover:bg-zinc-100"}`}>
              {d.day === 1 || d.today ? <span className="block text-[0.625rem] leading-none opacity-70">{d.month}</span> : null}{d.day}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[0.75rem] text-zinc-500">Earlier days can’t be picked. Up to four weeks ahead here.</p>
      </div>
      <label className="grid content-start gap-1 text-[0.8125rem] font-semibold text-zinc-700">Time (Toronto)
        <select value={time} onChange={(e) => onChange(date, e.target.value)} className={`${SELECT} font-normal`}>
          {times.length === 0 && <option value="">No times left today</option>}
          {times.map((t) => <option key={t} value={t}>{label12(t)}</option>)}
        </select>
      </label>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="time" value={time} />
    </div>
  );
}

function firstSlot(nowIso: string) {
  const d = scheduleDays(nowIso, 2).find((x) => scheduleTimes(x.date, nowIso).length)!;
  const ts = scheduleTimes(d.date, nowIso);
  return { date: d.date, time: ts.includes("09:00") ? "09:00" : ts[0] };
}

/** CMS Phase 6e (Dec 10, SK): "Schedule a post", from the team member's own account. */
export function ScheduleForm({ nowIso, me }: { nowIso: string; me: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ScheduleState, FormData>(cmsSchedulePost, {});
  const [body, setBody] = useState("");
  const [when, setWhen] = useState(() => firstSlot(nowIso));
  useEffect(() => { if (state.ok) { setBody(""); router.refresh(); } }, [state, router]);
  const at = when.time ? zonedToUtc(when.date, when.time, "ET").toISOString() : null;
  return (
    <Card title="Schedule a post">
      <form onSubmit={(e) => { e.preventDefault(); action(new FormData(e.currentTarget)); }} className="grid gap-3">
        <textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={POST_MAX} placeholder="Write the post now; it goes out at the time you pick" aria-label="Post text" className={`${INPUT} h-auto py-2`} />
        <WhenPicker nowIso={nowIso} date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
        <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700 sm:max-w-[16rem]">Who sees it
          <select name="visibility" defaultValue="public" className={`${SELECT} font-normal`}>
            <option value="public">Everyone, including visitors</option>
            <option value="members">Members only</option>
          </select>
        </label>
        {at && <p className="text-[0.8125rem] text-zinc-600">Goes out <b>{goesOut(at)}</b> from your account ({me}). It publishes on its own; nobody needs to press anything.</p>}
        {state.error && <p role="alert" className="text-[0.8125rem] text-rose-700">{state.error}</p>}
        {state.ok && <p role="status" className="text-[0.8125rem] text-emerald-700">{state.ok}</p>}
        <button type="submit" disabled={pending || !body.trim() || !at} className={`${BTN_PRIMARY} w-fit`}>{pending ? "Scheduling…" : "Schedule post"}</button>
      </form>
    </Card>
  );
}

/** "Change time" on a scheduled post. */
export function RescheduleForm({ postId, nowIso, at }: { postId: string; nowIso: string; at: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ScheduleState, FormData>(cmsReschedulePost.bind(null, postId), {});
  const start = useMemo(() => {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(at));
    const g = Object.fromEntries(p.map((x) => [x.type, x.value]));
    const date = `${g.year}-${g.month}-${g.day}`, time = `${String(+g.hour % 24).padStart(2, "0")}:${g.minute}`;
    return scheduleTimes(date, nowIso).includes(time) ? { date, time } : firstSlot(nowIso);
  }, [at, nowIso]);
  const [when, setWhen] = useState(start);
  useEffect(() => { if (state.ok) router.refresh(); }, [state, router]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); action(new FormData(e.currentTarget)); }} className="grid gap-2 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
      <WhenPicker nowIso={nowIso} date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
      {state.error && <p role="alert" className="text-[0.8125rem] text-rose-700">{state.error}</p>}
      {state.ok && <p role="status" className="text-[0.8125rem] text-emerald-700">{state.ok}</p>}
      <button type="submit" disabled={pending || !when.time} className={`${BTN_PRIMARY} w-fit`}>{pending ? "Saving…" : "Save new time"}</button>
    </form>
  );
}
