"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Ic } from "@/components/zip/ic";

/** Round 5 (item 3): for members with more than one business, a compact selector of their Business Pages. */
export function BizPicker({ list }: { list: { slug: string; name: string; logo: string | null; live: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="pbizpick" ref={box}>
      <button type="button" className="btn sm pbizbtn" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>
        <Ic n="store" s={13} />Business Pages<Ic n="down" s={12} />
      </button>
      {open && (
        <ul className="pbizmenu" aria-label="Your Business Pages">
          {list.map((b) => (
            <li key={b.slug}>
              <Link href={b.live ? `/businesses/${b.slug}` : `/businesses/mine/${b.slug}`} onClick={() => setOpen(false)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="pbizlogo sm" aria-hidden="true">{b.logo ? <img src={b.logo} alt="" /> : b.name.charAt(0).toUpperCase()}</span>
                <span className="grow">{b.name}</span>
                <small>{b.live ? "View" : "Finish"}</small>
              </Link>
            </li>
          ))}
          <li className="pbizmanage"><Link href="/businesses/mine" onClick={() => setOpen(false)}>Manage in My Businesses</Link></li>
        </ul>
      )}
    </div>
  );
}
