"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { cmsFindMembers } from "@/app/cms/event-actions";
import { cmsMoveInstructor, cmsRemoveEnrolment } from "@/app/cms/course-actions";
import { addInstructor, removeInstructor } from "@/app/(hub)/course-actions";
import type { Enrolment } from "@/lib/cms-courses";
import type { Person } from "@/lib/courses-shared";
import { askConfirm } from "@/components/cms/confirm";
import { MenuAction, MenuLink, RowMenu } from "@/components/cms/list-kit";
import { Empty, INPUT, TABLE, TD, TH, TH_ACT, TD_ACT, TR } from "@/components/cms/ui";

const ICON = "grid h-7 w-7 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30";
const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

/** CMS Phase 5b (Dec 9, SK): the people who teach a course, in order. Changes save at once. */
export function CourseInstructors({ courseId, people }: { courseId: string; people: Person[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; full_name: string; headline: string }[]>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => start(async () => setFound(await cmsFindMembers(term))), 250);
    return () => clearTimeout(t);
  }, [q]);
  const act = (fn: () => Promise<{ error?: string }>) => start(async () => { setErr(""); const r = await fn(); if (r?.error) setErr(r.error); router.refresh(); });
  const taken = new Set(people.map((p) => p.id));
  return (
    <div className="grid max-w-2xl gap-3">
      {err && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.8438rem] text-rose-800">{err}</p>}
      {people.length === 0 && <p className="text-[0.875rem] text-zinc-500">No instructors yet. A course needs at least one to be published.</p>}
      <ul className="grid gap-2">
        {people.map((p, i) => (
          <li key={p.id} className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2">
            <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-zinc-200 text-[0.75rem] font-bold text-zinc-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.avatar ? <img src={p.avatar} alt="" className="h-full w-full object-cover" /> : initials(p.name)}
            </span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[0.875rem] font-semibold">{p.name}</b>
              <span className="block truncate text-[0.8125rem] text-zinc-500">{[p.role, i === 0 ? "Lead" : ""].filter(Boolean).join(" · ")}</span>
            </div>
            <button type="button" className={ICON} aria-label={`Move ${p.name} up`} disabled={i === 0 || pending} onClick={() => act(() => cmsMoveInstructor(courseId, p.id, -1))}><ArrowUp className="h-3.5 w-3.5" /></button>
            <button type="button" className={ICON} aria-label={`Move ${p.name} down`} disabled={i === people.length - 1 || pending} onClick={() => act(() => cmsMoveInstructor(courseId, p.id, 1))}><ArrowDown className="h-3.5 w-3.5" /></button>
            <button type="button" className={ICON} aria-label={`Remove ${p.name}`} disabled={pending}
              onClick={async () => { if (await askConfirm(`Remove ${p.name} as an instructor? They can no longer edit this course or mark tasks.`, { ok: "Remove" })) act(() => removeInstructor(courseId, p.id)); }}>
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="grid gap-1">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a member by name" aria-label="Add an instructor" className={INPUT} />
        {found.length > 0 && (
          <ul className="grid rounded-lg border border-zinc-200 bg-white p-1" aria-label="Members">
            {found.map((m) => (
              <li key={m.id}>
                <button type="button" disabled={taken.has(m.id) || pending} onClick={() => { setQ(""); setFound([]); act(() => addInstructor(courseId, m.id)); }}
                  className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-50 disabled:opacity-50">
                  <b className="text-[0.875rem] font-semibold">{m.full_name}</b><span className="truncate text-[0.8125rem] text-zinc-500">{taken.has(m.id) ? "Already teaching" : m.headline}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-[0.8125rem] text-zinc-500">Instructors can edit the course on the hub and mark tasks. The first one is shown as the lead.</p>
    </div>
  );
}

type Show = "all" | "going" | "done";
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" }) : "—");

/** CMS Phase 5b (Dec 9, SK): who is enrolled and how far they got. */
export function CourseEnrolments({ courseId, rows, total, quizzes, paid }: { courseId: string; rows: Enrolment[]; total: number; quizzes: number; paid: boolean }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const term = q.trim().toLowerCase();
  const list = useMemo(
    () => rows.filter((r) => (show === "all" || (show === "done") === !!r.completed_at) && (!term || r.full_name.toLowerCase().includes(term) || r.email.toLowerCase().includes(term))),
    [rows, show, term],
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or email" aria-label="Search enrolments" className={`${INPUT} w-full sm:w-80`} />
        <div role="radiogroup" aria-label="Show" className="inline-flex overflow-hidden rounded-lg border border-zinc-300">
          {([["all", "All"], ["going", "In progress"], ["done", "Finished"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={show === k} onClick={() => setShow(k)}
              className={`px-3 py-1.5 text-[0.8438rem] font-semibold ${show === k ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        {list.length === 0 ? <Empty>{rows.length === 0 ? "Nobody has enrolled yet." : "Nobody matches."}</Empty> : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH}>Member</th><th className={TH}>Enrolled</th><th className={TH}>Progress</th>{quizzes > 0 && <th className={TH}>Quizzes passed</th>}<th className={TH}>Last active</th><th className={TH_ACT}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.map((r) => {
                  const pct = r.completed_at ? 100 : total ? Math.round((r.done / total) * 100) : 0;
                  return (
                    <tr key={r.member_id} className={TR}>
                      <td className={TD}><b className="block font-semibold text-zinc-900">{r.full_name || "Member"}</b><span className="text-[0.8125rem] text-zinc-500">{r.headline || r.email}</span></td>
                      <td className={`${TD} text-zinc-600`}>{day(r.enrolled_at)}</td>
                      <td className={TD}>
                        <span className="inline-flex items-center gap-2">
                          <span className="h-1.5 w-28 overflow-hidden rounded-full bg-zinc-100" aria-hidden><span className="block h-full bg-sky-600" style={{ width: `${pct}%` }} /></span>
                          <span className="text-[0.8438rem]">{r.completed_at ? "Finished" : `${r.done} of ${total}`}</span>
                        </span>
                      </td>
                      {quizzes > 0 && <td className={`${TD} text-zinc-600`}>{r.quizzes_passed}/{quizzes}</td>}
                      <td className={`${TD} text-zinc-600`}>{day(r.last_opened_at)}</td>
                      <td className={TD_ACT}>
                        <RowMenu label={`Actions for ${r.full_name}`}>
                          <MenuLink href={`/cms/members/${r.member_id}`}>View member</MenuLink>
                          <MenuAction danger action={cmsRemoveEnrolment.bind(null, courseId, r.member_id)}
                            confirm={`Remove ${r.full_name || "this member"} from the course? Their progress goes too.${paid ? " This does not refund them: refund the payment in Stripe first." : ""}`}>
                            Remove from course
                          </MenuAction>
                        </RowMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
