"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setHelpStatus } from "@/app/(hub)/maple-help-actions";
import { toast } from "@/components/toast";

/**
 * Update 83 (feedback round 4): a community help request made with Maple has a status: Open, In discussion or
 * Resolved. The member who asked changes it here; everyone else sees it.
 */
const LABEL: Record<string, string> = { open: "Open", discussion: "In discussion", resolved: "Resolved" };

export function HelpStatus({ postId, status, mine }: { postId: string; status: string; mine: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(status);
  const [busy, start] = useTransition();
  if (!mine) return <p className="mlhstbar"><span>Help request</span><span className={`mlhst ${v}`}>{LABEL[v] ?? "Open"}</span></p>;
  const pick = (next: string) => {
    if (next === v) return;
    const prev = v;
    setV(next);
    start(async () => {
      const r = await setHelpStatus(postId, next);
      if (r.error) { setV(prev); toast(r.error, "error"); return; }
      toast(`Marked as ${LABEL[next]}`, "ok");
      router.refresh();
    });
  };
  return (
    <div className="mlhstbar" role="radiogroup" aria-label="Status of your help request">
      <span>Your help request is</span>
      {Object.entries(LABEL).map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={v === k} disabled={busy} className={`mlhst ${k}${v === k ? " on" : ""}`} onClick={() => pick(k)}>{l}</button>
      ))}
    </div>
  );
}
