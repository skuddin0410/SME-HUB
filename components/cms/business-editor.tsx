"use client";

import { useActionState } from "react";
import { saveBusinessAll } from "@/app/(hub)/business-actions";
import type { BizState } from "@/app/(hub)/business-actions";
import { SaveBar } from "@/components/cms/editor-kit";
import { FieldChecks } from "@/components/cms/merge-kit";

/**
 * CMS Phase 4b (Dec 9, SK): the business Details tab in the CMS as ONE form with ONE Save bar. The sections are the
 * owner's own fields (passed in as children, in "bare" mode), so a field added for owners still shows up here.
 */
export function CmsBusinessDetails({ id, back, children }: { id: string; back: string; children: React.ReactNode }) {
  const [state, action, pending] = useActionState<BizState, FormData>(saveBusinessAll, {});
  return (
    <form action={action} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      {children}
      <FieldChecks />
      {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-700">{state.error}</p>}
      <SaveBar label="Save" pending={pending} />
    </form>
  );
}

/** One titled section of the CMS business editor. */
export function EditorSection({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {hint && <p className="muted small" style={{ marginTop: -4, marginBottom: 12 }}>{hint}</p>}
      {children}
    </section>
  );
}
