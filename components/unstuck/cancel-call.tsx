"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelPeerCall } from "@/app/(hub)/unstuck-actions";
import { toast } from "@/components/toast";

/** Update 77: cancel an owner call (asks once, inline, no browser dialog). */
export function CancelCall({ id }: { id: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await cancelPeerCall(id).catch(() => ({ error: "That didn’t work. Try again." }));
    setBusy(false);
    if (r.error) return toast(r.error);
    toast("Call cancelled. The other person has been told.");
    router.refresh();
  };
  return sure ? (
    <span style={{ display: "flex", gap: 6 }}>
      <button type="button" className="btn sm ghost" onClick={() => setSure(false)}>Keep it</button>
      <button type="button" className="btn sm" disabled={busy} onClick={go}>{busy ? "Cancelling…" : "Yes, cancel"}</button>
    </span>
  ) : (
    <button type="button" className="btn sm ghost" onClick={() => setSure(true)}>Cancel</button>
  );
}
