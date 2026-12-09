"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertTriangle, CheckCircle2, Loader2, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FLASH_MAX, FLASH_OK_PARAM, FLASH_PARAM, UNDO_PARAM } from "@/lib/cms-flash";
import { cmsUndoDelete } from "@/app/cms/actions";

const UNDO_SECONDS = 10;

/** Shows what went wrong with the last CMS action (?cmserr=…), or what it did (?cmsok=…), with a button to dismiss it. */
export function CmsFlash() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const error = params.get(FLASH_PARAM)?.slice(0, FLASH_MAX);
  const ok = params.get(FLASH_OK_PARAM)?.slice(0, FLASH_MAX);
  const undo = params.get(UNDO_PARAM);
  const message = error || ok;
  if (!message) return null;
  const dismiss = () => {
    const next = new URLSearchParams(params.toString());
    next.delete(FLASH_PARAM);
    next.delete(FLASH_OK_PARAM);
    next.delete(UNDO_PARAM);
    const q = next.toString();
    router.replace(q ? `${path}?${q}` : path, { scroll: false });
  };
  if (ok && undo && /^[0-9a-f-]{36}$/i.test(undo)) return <UndoToast key={undo} message={ok} batch={undo} onDone={dismiss} />;
  return (
    <div
      role={error ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-2xl border p-4 text-[0.875rem] ${error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
    >
      {error ? <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none" />}
      <p className="min-w-0 flex-1">{message}</p>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className={`flex-none rounded p-0.5 ${error ? "hover:bg-rose-100" : "hover:bg-emerald-100"}`}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * Dec 9 (SK): "Post deleted. Undo" for 10 seconds after a delete. Undo puts everything from that delete back.
 * After 10 seconds the toast goes; the item stays in the trash for 30 days.
 */
function UndoToast({ message, batch, onDone }: { message: string; batch: string; onDone: () => void }) {
  const [left, setLeft] = useState(UNDO_SECONDS);
  useEffect(() => {
    if (left <= 0) {
      onDone();
      return;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left, onDone]);
  return (
    <div role="status" className="fixed bottom-6 left-1/2 z-50 w-[26rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden rounded-xl bg-zinc-900 text-white shadow-2xl">
      <form action={cmsUndoDelete.bind(null, batch)} className="flex items-center gap-3 px-4 py-3 text-[0.875rem]">
        <CheckCircle2 className="h-4 w-4 flex-none text-emerald-400" />
        <span className="min-w-0 flex-1">{message}</span>
        <UndoButton />
        <button type="button" onClick={onDone} aria-label="Dismiss" className="rounded p-0.5 text-zinc-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </form>
      <span aria-hidden className="block h-[3px] bg-[#0079C4] transition-[width] duration-1000 ease-linear" style={{ width: `${(left / UNDO_SECONDS) * 100}%` }} />
    </div>
  );
}

function UndoButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex items-center gap-1 font-bold text-[#7cc4ff] hover:underline">
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      Undo
    </button>
  );
}
