"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ic } from "@/components/zip/ic";

export type NavRow = { href: string; ic: string; label: string; count?: number; muted?: boolean };
export type NavGroup = { label: string; rows: NavRow[] };

/** Round 3 (item 7): the left-side shortcuts in small labelled groups, with the current page marked. */
export function LeftNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  // Bookmarks lives on the feed page (?saved=1), so it isn't marked; every other shortcut is its own page
  const isActive = (href: string) => !href.includes("?") && (path === href || path.startsWith(href + "/"));
  return (
    <nav className="card mcard lnav" aria-label="Your shortcuts">
      {groups.map((g) => (
        <div className="lngroup" key={g.label}>
          <h2 className="lnlabel">{g.label}</h2>
          {g.rows.map((r) => {
            const on = isActive(r.href);
            return (
              <Link key={r.href} className={"mrow" + (on ? " on" : "")} href={r.href} aria-current={on ? "page" : undefined}>
                <Ic n={r.ic} s={18} />
                {r.label}
                <span className="end">
                  {r.count && r.count > 0 ? (
                    <span className={r.muted ? "lncount muted" : "lncount"} aria-label={`${r.count} ${r.muted ? "saved" : "unread"}`}>{r.count > 99 ? "99+" : r.count}</span>
                  ) : (
                    <Ic n="right" s={16} />
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
