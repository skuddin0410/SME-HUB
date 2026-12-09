"use client";

import { askConfirm } from "@/components/cms/confirm";
import { startTransition, useActionState, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { cmsContentStatus, cmsDeleteContent, cmsSaveContent, type RowState } from "@/app/cms/content-actions";
import { SaveBar } from "@/components/cms/editor-kit";
import { isoToTorontoLocal, type Field } from "@/lib/cms-content";
import { BTN_DANGER, BTN_OUTLINE, INPUT, SELECT } from "@/components/cms/ui";

const AREA = "min-h-24 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[0.875rem] text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15";

function value(f: Field, row: Record<string, unknown> | null): string {
  const v = row?.[f.key];
  if (v === null || v === undefined) return "";
  if (f.kind === "datetime") return isoToTorontoLocal(String(v));
  if (f.kind === "lines") return Array.isArray(v) ? v.join("\n") : String(v);
  return String(v);
}

/** The add or edit form for one piece of content. Errors show beside the field they belong to. */
export function ContentForm({ slug, id, fields, row, options }: { slug: string; id: string | null; fields: Field[]; row: Record<string, unknown> | null; options: Record<string, [string, string][]> }) {
  const [state, action, pending] = useActionState<RowState, FormData>(cmsSaveContent.bind(null, slug, id), {});
  return (
    // submitted by hand (not <form action>), so React doesn't clear what was typed when the server sends back a message
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="flex flex-col gap-4" noValidate>
      {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}
      {fields.map((f) => {
        const err = state.fields?.[f.key];
        const fid = `f-${f.key}`;
        const described = [f.hint ? `${fid}-h` : "", err ? `${fid}-e` : ""].filter(Boolean).join(" ") || undefined;
        const common = { id: fid, name: f.key, "aria-invalid": err ? true : undefined, "aria-describedby": described };
        const opts = f.options ?? options[f.key] ?? [];
        if (f.kind === "id" && id !== null) {
          return (
            <div key={f.key} className="flex flex-col gap-1">
              <span className="text-[0.8125rem] font-semibold text-zinc-700">{f.label}</span>
              <code className="text-[0.875rem] text-zinc-600">{id}</code>
            </div>
          );
        }
        return (
          <div key={f.key} className="flex flex-col gap-1">
            {f.kind === "bool" ? (
              <label className="flex items-center gap-2 text-[0.875rem] text-zinc-800">
                <input type="checkbox" {...common} defaultChecked={row?.[f.key] === true} className="h-4 w-4" />
                {f.label}
              </label>
            ) : (
              <>
                <label htmlFor={fid} className="text-[0.8125rem] font-semibold text-zinc-700">
                  {f.label}
                  {f.required && <span className="text-rose-600"> *</span>}
                </label>
                {f.kind === "select" ? (
                  <select {...common} defaultValue={value(f, row)} className={SELECT}>
                    {!f.required && !opts.some(([v]) => v === "") && <option value="">—</option>}
                    {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                ) : f.kind === "textarea" || f.kind === "lines" || f.kind === "html" ? (
                  <textarea {...common} defaultValue={value(f, row)} rows={f.kind === "html" ? 18 : 4} maxLength={f.kind === "lines" ? undefined : f.max}
                    className={`${AREA} ${f.kind === "html" ? "font-mono text-[0.8125rem]" : ""}`} />
                ) : (
                  <input {...common} defaultValue={value(f, row)} className={INPUT}
                    type={f.kind === "number" ? "number" : f.kind === "datetime" ? "datetime-local" : f.kind === "date" ? "date" : "text"}
                    min={f.kind === "number" ? f.min : undefined} max={f.kind === "number" ? f.max : undefined}
                    maxLength={f.kind === "text" || f.kind === "id" ? f.max : undefined} required={f.required} />
                )}
              </>
            )}
            {f.hint && <p id={`${fid}-h`} className="text-[0.75rem] text-zinc-500">{f.hint}</p>}
            {err && <p id={`${fid}-e`} className="text-[0.8125rem] text-rose-700">{err}</p>}
          </div>
        );
      })}
      <SaveBar label={id === null ? "Add" : "Save"} pending={pending} />
    </form>
  );
}

/** Delete, after asking. Shows why when the database refuses. */
export function DeleteContent({ slug, id, noun }: { slug: string; id: string; noun: string }) {
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" className={BTN_DANGER} disabled={pending}
        onClick={async () => {
          if (!(await askConfirm(`Delete this ${noun} for good? This can't be undone.`))) return;
          start(async () => {
            const r = await cmsDeleteContent(slug, id);
            if (r?.error) setErr(r.error);
          });
        }}>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Delete {noun}
      </button>
      {err && <p role="alert" className="text-[0.8125rem] text-rose-700">{err}</p>}
    </div>
  );
}

/** Status buttons that go through a database function (jobs). */
export function StatusButtons({ slug, id, current, options }: { slug: string; id: string; current: string; options: [string, string][] }) {
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.filter(([v]) => v !== current).map(([v, label]) => (
        <button key={v} type="button" disabled={pending} className={v === "removed" ? BTN_DANGER : BTN_OUTLINE}
          onClick={async () => {
            if (v === "removed" && !(await askConfirm("Remove this job from SMB Circle?"))) return;
            setErr("");
            start(async () => {
              const r = await cmsContentStatus(slug, id, v);
              if (r.error) setErr(r.error);
            });
          }}>
          {label}
        </button>
      ))}
      {err && <p role="alert" className="text-[0.8125rem] text-rose-700">{err}</p>}
    </div>
  );
}
