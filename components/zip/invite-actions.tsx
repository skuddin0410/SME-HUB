"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removeConnection } from "@/app/(hub)/actions";
import { remindInvite } from "@/app/(hub)/network-actions";
import { toast } from "@/components/toast";

/** Update 64 (review item 15): Pending, with Remind (once, after 7 days) and Withdraw, on "Invitations you sent". */
export function InviteActions({ id, name, canRemind, reminded }: { id: string; name: string; canRemind: boolean; reminded: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(reminded);
  const [sure, setSure] = useState(false);
  const router = useRouter();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Pending</span>
      {canRemind && !done && (
        <button
          type="button"
          disabled={pending}
          className="rounded-full border px-3 py-1 text-xs font-semibold hover:bg-muted"
          onClick={() => start(async () => {
            const r = await remindInvite(id).catch(() => ({ error: "Could not send the reminder." }) as { ok?: true; error?: string });
            if (r.ok) { setDone(true); toast(`Reminder sent to ${name}`); } else toast(r.error ?? "Could not send the reminder.");
          })}
        >
          Remind
        </button>
      )}
      {done && <span className="text-xs text-muted-foreground">Reminder sent</span>}
      {sure ? (
        <>
          <button type="button" disabled={pending} className="rounded-full border border-rose-300 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            onClick={() => start(async () => { try { await removeConnection(id); toast("Invitation withdrawn"); router.refresh(); } catch { toast("Could not withdraw it. Try again."); } })}>
            Yes, withdraw
          </button>
          <button type="button" className="text-xs text-muted-foreground" onClick={() => setSure(false)}>Keep it</button>
        </>
      ) : (
        <button type="button" className="text-xs font-semibold text-muted-foreground hover:text-foreground" onClick={() => setSure(true)}>Withdraw</button>
      )}
    </span>
  );
}
