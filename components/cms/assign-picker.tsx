"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";
import { cmsAssign, type InboxKind } from "@/app/cms/inbox-actions";

export type Assignee = { id: string; name: string; open?: number };

/**
 * CMS Phase 6b (Dec 9, SK): who has this inbox item. Changes save at once; "You" is highlighted so your own items
 * stand out in a list.
 */
export function AssignPicker({ kind, id, current, team, me, label }: { kind: InboxKind; id: string; current: string | null; team: Assignee[]; me: string; label: string }) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const mine = value === me;
  return (
    <span className="inline-flex flex-col gap-0.5">
      <label className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[0.8125rem] ${mine ? "border-sky-200 bg-sky-50 text-sky-950" : "border-zinc-300 bg-white text-zinc-700"} ${pending ? "opacity-60" : ""}`}>
        <UserRound className="h-3.5 w-3.5 flex-none" aria-hidden />
        <span className="sr-only">Assigned to, for {label}</span>
        <select value={value} disabled={pending} className="max-w-[11rem] bg-transparent font-medium focus:outline-none"
          onChange={(e) => {
            const next = e.target.value;
            const was = value;
            setValue(next);
            setErr("");
            start(async () => {
              const r = await cmsAssign(kind, id, next);
              if (r.error) { setValue(was); setErr(r.error); }
              router.refresh();
            });
          }}>
          <option value="">Nobody</option>
          <option value={me}>You</option>
          {team.filter((t) => t.id !== me).map((t) => <option key={t.id} value={t.id}>{t.name}{typeof t.open === "number" ? ` · ${t.open} open` : ""}</option>)}
        </select>
      </label>
      {err && <span role="alert" className="text-[0.75rem] text-rose-700">{err}</span>}
    </span>
  );
}
