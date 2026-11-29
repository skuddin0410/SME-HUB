import { getViewer } from "@/lib/hub";
import { Ic } from "@/components/zip/ic";
import type { WelcomeWeek } from "@/app/(hub)/safety-actions";
import { WhyButton } from "./why-button";

/** Update 41: the Welcome week card at the top of the right column, with the days left and the two steps that shorten it. */
export async function WelcomeWeekCard() {
  const { supabase, userId } = await getViewer();
  if (!userId) return null;
  const { data } = await supabase.rpc("my_welcome_week");
  const w = data as WelcomeWeek;
  if (!w || w.limited || w.left <= 0) return null;
  const both = w.photo && w.conn;
  const target = both ? w.fast : w.days;
  const d = w.left;
  // Update 64 (review item 12): one clear story: which day it is, the real end date, what is limited and why, and how
  // each step shortens it. The numbers all come from the same database function, so they always agree.
  const ends = new Date(Date.now() + d * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Toronto", weekday: "short", month: "short", day: "numeric" });
  const LIMITS: [string, string][] = [
    ["Links in posts and messages", "stops spam links"],
    ["Starting a group", "groups need real members"],
    ["Offer posts", "stops sales spam"],
    [`More than ${w.conn_day} connection requests or ${w.msgs_day} new messages a day`, "stops mass messaging"],
  ];
  return (
    <div className="card sfwel">
      <div className="sfwh">
        <span className="sfwi"><Ic n="spark" s={16} /></span>
        <div><b>Welcome week · day {Math.min(w.day, target)} of {target}</b><small>{d <= 1 ? "Everything unlocks tomorrow" : `Everything unlocks on ${ends}`}</small></div>
      </div>
      <span className="sfwbar"><i style={{ width: `${Math.min(100, Math.round((w.day / target) * 100))}%` }} /></span>
      <p>To keep SME Hub free of spam, these are limited in your first week:</p>
      <ul className="sflim">
        {LIMITS.map(([what, why]) => <li key={what}><b>{what}</b><small>{why}</small></li>)}
      </ul>
      <p className="sfmut sm" style={{ marginTop: 6 }}><b>Finish early:</b> {both ? `you’ve done both, so it ends after day ${w.fast} instead of day ${w.days}.` : `do both steps and it ends after day ${w.fast} instead of day ${w.days}.`}</p>
      <ul>
        <li className={w.photo ? "ok" : ""}>{w.photo ? <Ic n="check" s={12} /> : <i />}Add a profile photo</li>
        <li className={w.conn ? "ok" : ""}>{w.conn ? <Ic n="check" s={12} /> : <i />}Make one connection</li>
      </ul>
      <WhyButton />
    </div>
  );
}
