"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { acceptAnswer } from "@/app/(hub)/unstuck-actions";
import { toast } from "@/components/toast";

/** Update 77: the asker picks the answer that helped (or clears it). */
export function AcceptPick({ postId, current, answers }: { postId: string; current: string | null; answers: { id: string; name: string; text: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  if (!answers.length) return null;
  const pick = async (id: string | null) => {
    setBusy(id ?? "none");
    const r = await acceptAnswer(postId, id).catch(() => ({ error: "That didn’t work. Try again." }));
    setBusy("");
    if (r.error) return toast(r.error);
    toast(id ? "Marked. Thanks for closing the loop." : "Cleared.");
    router.refresh();
  };
  return (
    <details className="card" open={!current}>
      <summary>{current ? "Change the answer that helped" : "Did an answer help? Mark it so others find it"}</summary>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {answers.map((a) => (
          <li key={a.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span className="grow small"><b>{a.name}</b>: {a.text}{a.text.length >= 140 ? "…" : ""}</span>
            {a.id === current
              ? <button type="button" className="btn sm ghost" disabled={!!busy} onClick={() => pick(null)}>Clear</button>
              : <button type="button" className="btn sm" disabled={!!busy} onClick={() => pick(a.id)}>{busy === a.id ? "Saving…" : "This helped"}</button>}
          </li>
        ))}
      </ul>
    </details>
  );
}
