"use client";

import { confirmThenSubmit } from "@/components/cms/confirm";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ChevronRight, Loader2 } from "lucide-react";
import { navGroupOpen, navMatches } from "@/lib/cms-nav";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps every CMS page in step with the hub. The database writes each change on the hub to
 * cms_events (staff-only); this listens to that table over Supabase Realtime and re-renders the
 * page a moment after something happens, so lists, counts and the activity feed stay current.
 */
// CMS review R2: the badge remembers the last state across pages, and says Offline only after two failures in a row
let lastLive: "connecting" | "live" | "offline" = "connecting";

export function LiveSync() {
  const router = useRouter();
  const [state, setState] = useState<"connecting" | "live" | "offline">(lastLive);
  const failures = useRef(0);
  const [fresh, setFresh] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("cms-events")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cms_events" }, () => {
        setFresh((n) => n + 1);
        if (timer.current) clearTimeout(timer.current);
        // several changes in a burst (a cascade, a busy minute) become one refresh
        timer.current = setTimeout(() => {
          router.refresh();
          setTimeout(() => setFresh(0), 1500);
        }, 700);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          failures.current = 0;
          lastLive = "live";
          setState("live");
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          failures.current += 1;
          if (failures.current >= 2) { lastLive = "offline"; setState("offline"); }
        }
      });
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [router]);

  const label = state === "live" ? (fresh ? `${fresh} new` : "Live") : state === "offline" ? "Offline" : "Connecting";
  return (
    <span
      role="status"
      title={state === "live" ? "Changes on the hub appear here automatically" : "Live updates are not connected. Refresh the page to see new changes."}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.7812rem] font-semibold ${
        state === "live" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : state === "offline" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-zinc-200 bg-zinc-50 text-zinc-600"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${state === "live" ? "bg-emerald-500" : state === "offline" ? "bg-rose-500" : "bg-zinc-400"} ${fresh ? "animate-ping" : ""}`} />
      {label}
    </span>
  );
}

export type NavItem = { href: string; label: string; badge?: number; icon: React.ReactNode };
export type NavGroup = { title: string; items: NavItem[]; pinned?: boolean; bottom?: boolean };

function NavLink({ i, on }: { i: NavItem; on: boolean }) {
  return (
    <li>
      <Link
        href={i.href}
        aria-current={on ? "page" : undefined}
        className={`flex h-[1.875rem] items-center gap-2.5 rounded-lg px-3 text-[0.875rem] transition-colors ${
          on ? "bg-zinc-900 font-semibold text-white" : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
        }`}
      >
        <span className={on ? "text-white" : "text-zinc-500"}>{i.icon}</span>
        <span className="flex-1 truncate">{i.label}</span>
        {!!i.badge && (
          <span className={`rounded-full px-1.5 text-[0.6875rem] font-bold leading-[1.125rem] ${on ? "bg-white text-zinc-900" : "bg-rose-600 text-white"}`}>{i.badge}</span>
        )}
      </Link>
    </li>
  );
}

/** One sidebar group. Unpinned groups fold, and open by themselves when they hold the current page. */
function Group({ g, here, best }: { g: NavGroup; here: string; best: string | undefined }) {
  const auto = navGroupOpen(g, here);
  const [open, setOpen] = useState(auto);
  // moving to a page inside a folded group opens it
  useEffect(() => {
    if (auto) setOpen(true);
  }, [auto]);
  const list = (
    <ul className="grid gap-0.5">
      {g.items.map((i) => (
        <NavLink key={i.href} i={i} on={i.href === best} />
      ))}
    </ul>
  );
  if (g.bottom) return <div className="mt-auto border-t border-zinc-100 pt-3">{list}</div>;
  if (g.pinned)
    return (
      <div>
        <p className="px-3 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-zinc-400">{g.title}</p>
        {list}
      </div>
    );
  const waiting = g.items.reduce((a, i) => a + (i.badge ?? 0), 0);
  const id = `cmsnav-${g.title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-lg px-3 py-1 text-[0.6875rem] font-bold uppercase tracking-wider text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800"
      >
        <span>{g.title}</span>
        <span className="flex items-center gap-1.5">
          {!open && waiting > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-[0.6875rem] font-bold normal-case leading-[1.125rem] tracking-normal text-white">{waiting}</span>}
          <ChevronRight aria-hidden className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
        </span>
      </button>
      <div id={id} hidden={!open} className="pt-0.5">
        {list}
      </div>
    </div>
  );
}

export function CmsNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  // on cms.smbhub.ca the address has no /cms prefix; links still use it and the middleware maps them
  const here = path.startsWith("/cms") ? path : `/cms${path === "/" ? "" : path}`;
  // the most specific item wins (Content › Events, not also More content)
  const best = groups.flatMap((g) => g.items.map((i) => i.href)).filter((h) => navMatches(h, here)).sort((a, b) => b.length - a.length)[0];
  return (
    <nav aria-label="CMS" className="flex flex-1 flex-col gap-2">
      {groups.map((g) => (
        <Group key={g.title} g={g} here={here} best={best} />
      ))}
    </nav>
  );
}

/** A submit button that asks first when the action cannot be undone. */
export function ConfirmSubmit({
  children,
  confirm,
  className,
  name,
  value,
  label,
}: {
  children: React.ReactNode;
  confirm?: string;
  className: string;
  name?: string;
  value?: string;
  /** for icon-only buttons: the accessible name and hover tooltip */
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      aria-label={label}
      title={label}
      disabled={pending}
      className={className}
      onClick={(e) => {
        if (confirm) confirmThenSubmit(e, confirm);
      }}
    >
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

/** The CMS is always light: if the hub's dark mode came along (a link from a dark hub page), it is turned off here. */
export function CmsLight() {
  useEffect(() => {
    const html = document.documentElement;
    const had = html.classList.contains("dark");
    html.classList.remove("dark");
    return () => {
      if (had) html.classList.add("dark");
    };
  }, []);
  return null;
}
