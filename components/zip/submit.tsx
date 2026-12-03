"use client";
import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { Check, UnsavedMark, saveWords, useSaveFeedback } from "@/components/save-feedback";

/**
 * Submit button in the guide's style; dims while the form is being sent.
 * Update 83: "Saving…" while sending, "Saved ✓" when done, and "Unsaved changes" beside it.
 */
export function ZipSubmit({ children, className = "btn", disabled = false, name, value }: { children: React.ReactNode; className?: string; disabled?: boolean; name?: string; value?: string }) {
  const { pending, data } = useFormStatus();
  const ref = useRef<HTMLButtonElement>(null);
  const st = useSaveFeedback(ref, pending);
  // a form with two buttons (Publish, Save draft): only the one pressed changes its words
  const mine = !name || !data || data.get(name) === value;
  const words = saveWords(children);
  return (
    <>
      <button ref={ref} type="submit" name={name} value={value} className={`${className}${st.phase === "done" && mine ? " saved" : ""}`} disabled={pending || disabled} aria-busy={pending || undefined} style={pending || disabled ? { opacity: 0.6 } : undefined}>
        {st.phase === "done" && mine && <Check />}
        {pending && mine && words ? words.busy : st.phase === "done" && mine && words ? words.done : children}
      </button>
      {st.dirty && !pending && st.phase !== "done" && name !== "then" && <UnsavedMark />}
    </>
  );
}
