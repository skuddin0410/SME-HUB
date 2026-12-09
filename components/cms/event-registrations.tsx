"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { wfSetAttendance } from "@/app/cms/workflow-actions";
import { cmsCancelRegistration } from "@/app/cms/event-actions";
import type { Registration } from "@/lib/cms-events";
import { MenuAction, MenuLink, RowMenu } from "@/components/cms/list-kit";
import { Empty, INPUT, TABLE, TD, TH, TH_ACT, TD_ACT, TR } from "@/components/cms/ui";

type Show = "all" | "in" | "out";
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });

/**
 * CMS Phase 5a (Dec 9, SK): who registered, and checking them in. Search by name or email; the switch saves at once.
 * Works on a phone at the door of an in-person event.
 */
export function EventRegistrations({ eventId, rows }: { eventId: string; rows: Registration[] }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const term = q.trim().toLowerCase();
  const list = useMemo(
    () => rows.filter((r) => (show === "all" || (show === "in") === !!r.checked_in_at) && (!term || r.full_name.toLowerCase().includes(term) || r.email.toLowerCase().includes(term))),
    [rows, show, term],
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or email to check someone in" aria-label="Search registrations" className={`${INPUT} w-full sm:w-96`} />
        <div role="radiogroup" aria-label="Show" className="inline-flex overflow-hidden rounded-lg border border-zinc-300">
          {([["all", "All"], ["in", "Checked in"], ["out", "Not yet"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={show === k} onClick={() => setShow(k)}
              className={`px-3 py-1.5 text-[0.8438rem] font-semibold ${show === k ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        {list.length === 0 ? (
          <Empty>{rows.length === 0 ? "Nobody has registered yet." : "Nobody matches."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH}>Member</th><th className={TH}>Headline</th><th className={TH}>Registered</th><th className={TH}>Checked in</th><th className={TH_ACT}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.user_id} className={TR}>
                    <td className={TD}><b className="block font-semibold text-zinc-900">{r.full_name || "Member"}</b><span className="text-[0.8125rem] text-zinc-500">{r.email}</span></td>
                    <td className={`${TD} max-w-[16rem] truncate text-zinc-600`}>{r.headline || "—"}</td>
                    <td className={`${TD} text-zinc-600`}>{day(r.registered_at)}</td>
                    <td className={TD}><CheckIn eventId={eventId} userId={r.user_id} name={r.full_name} at={r.checked_in_at} /></td>
                    <td className={TD_ACT}>
                      <RowMenu label={`Actions for ${r.full_name}`}>
                        <MenuLink href={`/cms/members/${r.user_id}`}>View member</MenuLink>
                        <MenuAction danger action={cmsCancelRegistration.bind(null, eventId, r.user_id)} confirm={`Cancel ${r.full_name || "this member"}'s registration? They are taken off the list and stop getting reminders.`}>
                          Cancel registration
                        </MenuAction>
                      </RowMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/** The check-in switch: saves at once, and goes back if the save fails. */
function CheckIn({ eventId, userId, name, at }: { eventId: string; userId: string; name: string; at: string | null }) {
  const router = useRouter();
  const [on, setOn] = useState(!!at);
  const [when, setWhen] = useState(at);
  const [pending, start] = useTransition();
  const flip = () => {
    const next = !on;
    setOn(next);
    setWhen(next ? new Date().toISOString() : null);
    start(async () => {
      const r = await wfSetAttendance(eventId, userId, next);
      if (!r.ok) { setOn(!next); setWhen(at); }
      router.refresh();
    });
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" role="switch" aria-checked={on} aria-label={`${name || "Member"} checked in`} disabled={pending} onClick={flip}
        className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-zinc-300"} disabled:opacity-60`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[1.125rem]" : "left-0.5"}`} />
      </button>
      {on && when && <span className="text-[0.8125rem] text-zinc-500">{clock(when)}</span>}
    </span>
  );
}
