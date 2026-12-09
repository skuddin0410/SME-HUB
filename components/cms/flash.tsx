"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FLASH_MAX, FLASH_OK_PARAM, FLASH_PARAM } from "@/lib/cms-flash";

/** Shows what went wrong with the last CMS action (?cmserr=…), or what it did (?cmsok=…), with a button to dismiss it. */
export function CmsFlash() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const error = params.get(FLASH_PARAM)?.slice(0, FLASH_MAX);
  const ok = params.get(FLASH_OK_PARAM)?.slice(0, FLASH_MAX);
  const message = error || ok;
  if (!message) return null;
  const dismiss = () => {
    const next = new URLSearchParams(params.toString());
    next.delete(FLASH_PARAM);
    next.delete(FLASH_OK_PARAM);
    const q = next.toString();
    router.replace(q ? `${path}?${q}` : path, { scroll: false });
  };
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
