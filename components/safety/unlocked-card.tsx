"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Ic } from "@/components/zip/ic";

/** Round 3 (item 3): the success state after Welcome week. Closing it hides it for good on this device. */
export function UnlockedCard({ userId }: { userId: string }) {
  const key = `smbhub.unlocked.${userId}`;
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { setShow(localStorage.getItem(key) !== "1"); } catch { setShow(true); }
  }, [key]);
  if (!show) return null;
  const close = () => {
    try { localStorage.setItem(key, "1"); } catch {}
    setShow(false);
  };
  return (
    <div className="card sfwel sfdone" role="status">
      <div className="sfwh">
        <span className="sfwi"><Ic n="check" s={16} /></span>
        <div><b>🎉 You’re fully unlocked</b><small>Welcome week is over. Links, groups, offers and messaging are all open to you.</small></div>
        <button type="button" className="iconbtn sfx" aria-label="Close" onClick={close}><Ic n="x" s={14} /></button>
      </div>
      <div className="sfdacts">
        <Link className="btn sm" href="/how-sme-hub-works" onClick={close}>Explore everything</Link>
        <Link className="linkbtn" href="/help/new-member-limits">New-member limits</Link>
      </div>
    </div>
  );
}
