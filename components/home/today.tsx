import Link from "next/link";
import { Ic } from "@/components/zip/ic";
import { getViewer } from "@/lib/hub";
import { getMyDeadlines } from "@/lib/deadlines-server";
import { daysUntil } from "@/lib/deadlines";
import { getGrantMe, getGrants } from "@/lib/grants-server";
import { rankMatches } from "@/lib/grants";
import { leadsWaiting } from "@/lib/leads";
import { greeting, plural, todayTask, whenText } from "@/lib/today";
import "@/styles/today.css";

/** Everyday links that used to fill the left column on Home. */
const SHORTCUTS: [string, string, string][] = [
  ["/tools", "calc", "Calculators"],
  ["/businesses/mine", "store", "My businesses"],
  ["/matches", "spark", "AI matches"],
  ["/groups", "users", "Groups"],
  ["/events", "cal", "Events"],
  ["/write", "edit", "Write a blog post"],
  ["/feed?saved=1", "bookmark", "Bookmarks"],
];

const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * "Today": what the owner's business needs first. One task, then four cards, each with one colour everywhere:
 * red for deadlines, green for funding, yellow for customers, violet for buying.
 */
export async function Today() {
  const { supabase, profile } = await getViewer();
  if (!profile) return null;
  // each part can fail or be missing on its own; the rest still shows
  const [D, me, grants, waiting] = await Promise.all([
    getMyDeadlines().catch(() => null),
    getGrantMe().catch(() => null),
    getGrants().catch(() => []),
    leadsWaiting(supabase).catch(() => null),
  ]);
  const due = D?.list.find((o) => !D.done[o.key]) ?? null;
  const next = due && D ? { t: due.t, iso: due.iso, days: daysUntil(due.iso, D.today) } : null;
  const hasDates = !!D?.setup || !!D?.custom.length;
  // only programs the team has checked count here, so the number can be trusted
  const open = me ? rankMatches(grants, { prov: me.prov, industry: me.industry, team: me.team }, me.hidden).filter(({ p, f }) => p.checked && f.urgency.level !== "closed") : [];
  const task = todayTask({ waiting, next, hasDates, grants: open.length });
  const first = (profile.full_name ?? "").trim().split(/\s+/)[0];

  return (
    <section className="today" aria-labelledby="today-h">
      <div className="tdhead">
        <div>
          <h2 id="today-h">{greeting()}{first ? `, ${first}` : ""}</h2>
          <p className="tdtask">{task.title}</p>
          <p className="tdtext">{task.text}</p>
        </div>
        <Link className="tdgo" href={task.href}>{task.cta}<Ic n="right" s={16} /></Link>
      </div>
      <div className="tdcards">
        <Link className="tdc tdc-due" href="/deadlines">
          <span className="tdk"><Ic n="cal2" s={18} />Next deadline</span>
          <b>{next ? shortDate(next.iso) : hasDates ? "All done" : "Not set up"}</b>
          <span className="tdd">{next ? `${next.t}, ${whenText(next.days)}` : hasDates ? "No dates are due." : "Add your GST/HST and payroll dates."}</span>
        </Link>
        <Link className="tdc tdc-fund" href="/grants">
          <span className="tdk"><Ic n="coin" s={18} />Funding</span>
          <b>{open.length ? plural(open.length, "match", "matches") : "Find funding"}</b>
          <span className="tdd">{open.length ? "Checked by our team." : "Search grants, loans and tax credits."}</span>
        </Link>
        <Link className="tdc tdc-cust" href="/leads">
          <span className="tdk"><Ic n="msg" s={18} />Customers</span>
          <b>{waiting ? `${waiting} waiting` : "No one waiting"}</b>
          <span className="tdd">{waiting ? "Reply today to win the job." : "New enquiries will show here."}</span>
        </Link>
        <Link className="tdc tdc-buy" href="/businesses">
          <span className="tdk"><Ic n="store" s={18} />Buy local</span>
          <b>Find a supplier</b>
          <span className="tdd">Message a Canadian business for a price.</span>
        </Link>
      </div>
      <nav className="tdlinks" aria-label="Your shortcuts">
        {SHORTCUTS.map(([href, ic, label]) => <Link key={href} href={href}><Ic n={ic} s={16} />{label}</Link>)}
      </nav>
    </section>
  );
}
