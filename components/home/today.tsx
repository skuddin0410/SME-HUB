import Link from "next/link";
import { AskBar } from "@/components/home/ask-bar";
import { Ic } from "@/components/zip/ic";
import { getViewer } from "@/lib/hub";
import { getMyDeadlines } from "@/lib/deadlines-server";
import { daysUntil } from "@/lib/deadlines";
import { getGrantMe, getGrants } from "@/lib/grants-server";
import { rankMatches } from "@/lib/grants";
import { HELPERS } from "@/lib/helpers";
import { leadsWaiting } from "@/lib/leads";
import { PREVIEW } from "@/lib/preview";
import { getMyReady } from "@/lib/ready";
import { greeting, plural, todayList, whenText } from "@/lib/today";
import "@/styles/today.css";

/** Links that used to fill the left column on Home (shown until the AI helpers are real). */
const SHORTCUTS: [string, string, string][] = [
  ["/tools", "calc", "Calculators"], ["/businesses/mine", "store", "My businesses"], ["/matches", "spark", "AI matches"], ["/groups", "users", "Groups"],
  ["/events", "cal", "Events"], ["/write", "edit", "Write a blog"], ["/unstuck", "help", "Get help"], ["/feed?saved=1", "bookmark", "Bookmarks"],
];
const BUYERS: [string, string, string][] = [["40 lunch boxes, every Tuesday", "Toronto", "2 hours ago"], ["Custom labels for 1,000 jars", "Hamilton", "Today"], ["Bookkeeper for a 5-person shop", "Ottawa", "Yesterday"]];
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Home, first screen: one question, four numbers, then three short panels. The order follows what an owner cares about:
 * people who want to pay them, dates that can cost them, then help. One colour per job, the same on every page.
 */
export async function Today() {
  const { supabase, userId, profile } = await getViewer();
  if (!profile) return null;
  // each part can fail or be missing on its own; the rest still shows
  const [D, me, grants, waiting, ready, biz] = await Promise.all([
    getMyDeadlines().catch(() => null),
    getGrantMe().catch(() => null),
    getGrants().catch(() => []),
    leadsWaiting(supabase).catch(() => null),
    getMyReady().catch(() => null),
    supabase.from("companies").select("id", { count: "exact", head: true }).eq("owner_id", userId!),
  ]);
  const due = D?.list.find((o) => !D.done[o.key]) ?? null;
  const next = due && D ? { t: due.t, iso: due.iso, days: daysUntil(due.iso, D.today) } : null;
  const hasDates = !!D?.setup || !!D?.custom.length;
  // only programs the team has checked count here, so the number can be trusted
  const open = me ? rankMatches(grants, { prov: me.prov, industry: me.industry, team: me.team }, me.hidden).filter(({ p, f }) => p.checked && f.urgency.level !== "closed") : [];
  const list = todayList({ profileDone: ready?.count === 5, waiting, next, hasDates, grants: open.length, hasBusiness: (biz.count ?? 0) > 0 });
  const done = list.filter((x) => x.done).length;
  const first = (profile.full_name ?? "").trim().split(/\s+/)[0];

  return (
    <div className="today">
      <AskBar hello={`${greeting()}${first ? `, ${first}` : ""}`} />
      <div className="tdcards">
        <Link className="tdc tdc-cust" href="/leads"><Ic n="msg" s={22} /><span><b>{waiting ? `${plural(waiting, "customer")} waiting` : "No one waiting"}</b><small>{waiting ? "Reply to win the job" : "New enquiries show here"}</small></span></Link>
        <Link className="tdc tdc-due" href="/deadlines"><Ic n="cal2" s={22} /><span><b>{next ? shortDate(next.iso) : hasDates ? "No dates due" : "Add tax dates"}</b><small>{next ? `${next.t}, ${whenText(next.days)}` : "We remind you before each one"}</small></span></Link>
        <Link className="tdc tdc-fund" href="/grants"><Ic n="coin" s={22} /><span><b>{open.length ? plural(open.length, "funding match", "funding matches") : "Find funding"}</b><small>{open.length ? "Checked by our team" : "Grants, loans and tax credits"}</small></span></Link>
        <Link className="tdc tdc-buy" href="/businesses"><Ic n="store" s={22} /><span><b>Buy local</b><small>Canadian suppliers near you</small></span></Link>
      </div>
      <div className="tdgrid">
        <section className="tdp" aria-labelledby="td-next">
          <div className="tdph"><h2 id="td-next">Do these next</h2><span>{done} of {list.length} done</span></div>
          <div className="tdbar" aria-hidden="true"><i style={{ width: `${(done / list.length) * 100}%` }} /></div>
          <ul className="tdlist">
            {list.map((x) => <li key={x.key} className={x.done ? "done" : undefined}><span className="tdtick" aria-hidden="true">{x.done && <Ic n="check" s={14} />}</span><span className="tdx"><b>{x.title}</b>{x.text && <small>{x.text}</small>}</span>{!x.done && <Link href={x.href} aria-label={`${x.cta}: ${x.title}`}>{x.cta}</Link>}</li>)}
          </ul>
        </section>
        {PREVIEW && (
          <section className="tdp" aria-labelledby="td-buyers">
            <div className="tdph"><h2 id="td-buyers">Buyers looking now</h2><span>Sample</span></div>
            <ul className="tdlist buyers">
              {BUYERS.map(([w, c, t]) => <li key={w}><span className="tdx"><b>{w}</b><small>{c}, {t.toLowerCase()}</small></span><Link href="/helpers/quotes?side=sell" aria-label={`Send a quote: ${w}`}>Send quote</Link></li>)}
            </ul>
            <Link className="tdmore" href="/helpers/quotes?side=sell">See all buyer requests<Ic n="right" s={14} /></Link>
          </section>
        )}
        <section className="tdp" aria-labelledby="td-help">
          <div className="tdph"><h2 id="td-help">{PREVIEW ? "AI helpers" : "Shortcuts"}</h2>{PREVIEW && <Link href="/helpers">See all</Link>}</div>
          <div className="tdhelp">
            {PREVIEW
              ? HELPERS.map((h) => <Link key={h.id} href={`/helpers/${h.id}`}><span className={`hpi t-${h.tone}`}><Ic n={h.ic} s={18} /></span>{h.short}</Link>)
              : SHORTCUTS.map(([href, ic, label]) => <Link key={href} href={href}><span className="hpi t-blue"><Ic n={ic} s={18} /></span>{label}</Link>)}
          </div>
        </section>
      </div>
    </div>
  );
}
