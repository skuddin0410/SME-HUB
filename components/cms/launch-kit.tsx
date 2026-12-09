"use client";

import { useState } from "react";
import { BTN_DANGER, INPUT } from "@/components/cms/ui";

/** A form whose button only works once the exact words are typed (Launch clean-up). */
export function TypedConfirm({ action, word, button, children }: { action: (form: FormData) => void; word: string; button: string; children?: React.ReactNode }) {
  const [v, setV] = useState("");
  const ok = v.trim().toUpperCase() === word;
  return (
    <form action={action} className="grid gap-2">
      {children}
      <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">To confirm, type {word}
        <input name="confirm" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" placeholder={word} className={`${INPUT} font-normal`} />
      </label>
      <button type="submit" disabled={!ok} className={`${BTN_DANGER} w-fit`}>{button}</button>
    </form>
  );
}
