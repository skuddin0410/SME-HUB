"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PartyPopper } from "lucide-react";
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
  // Dec 4 (SK): option B. A light green header with the news, then what's open and one clear next step.
  return (
    <div className="card unlk" role="status">
      <div className="unlkhead">
        <button type="button" className="unlkx" aria-label="Close" onClick={close}><Ic n="x" s={14} /></button>
        <span className="unlkic" aria-hidden="true"><PartyPopper size={20} strokeWidth={2} /></span>
        <b className="unlkt">You’re fully unlocked</b>
        <span className="unlks">Welcome week is over.</span>
      </div>
      <div className="unlkbody">
        <p>Post links, join groups, share offers and message any member.</p>
        <Link className="unlkgo" href="/how-smb-circle-works" onClick={close}>Explore SMB Circle</Link>
        <Link className="unlklim" href="/help/new-member-limits">See the new-member limits</Link>
      </div>
    </div>
  );
}
