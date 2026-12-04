"use client";

import { AlertTriangle, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FLASH_MAX, FLASH_PARAM } from "@/lib/cms-flash";

/** Shows what went wrong with the last CMS action (?cmserr=…), with a button to dismiss it. */
export function CmsFlash() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const message = params.get(FLASH_PARAM)?.slice(0, FLASH_MAX);
  if (!message) return null;
  const dismiss = () => {
    const next = new URLSearchParams(params.toString());
    next.delete(FLASH_PARAM);
    const q = next.toString();
    router.replace(q ? `${path}?${q}` : path, { scroll: false });
  };
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-[0.875rem] text-rose-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
      <p className="min-w-0 flex-1">{message}</p>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="flex-none rounded p-0.5 hover:bg-rose-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
