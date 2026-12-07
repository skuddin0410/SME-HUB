import { getViewer } from "@/lib/hub";
import { Ic } from "@/components/zip/ic";
import type { WelcomeWeek } from "@/app/(hub)/safety-actions";
import { WhyButton } from "./why-button";
import { UnlockedCard } from "./unlocked-card";
import Link from "next/link";

/** Update 41: the Welcome week card at the top of the right column, with the days left and the two steps that shorten it. */
export async function WelcomeWeekCard() {
  const { supabase, userId } = await getViewer();
  if (!userId) return null;
  const { data } = await supabase.rpc("my_welcome_week");
  const w = data as WelcomeWeek;
  if (!w) return <JustUnlocked />;
  if (w.limited || w.left <= 0) return null;
  const both = w.photo && w.conn;
  const target = both ? w.fast : w.days;
  const d = w.left;
  // Update 64 (review item 12): one clear story: which day it is, the real end date, what is limited and why, and how
  // each step shortens it. The numbers all come from the same database function, so they always agree.
  const ends = new Date(Date.now() + d * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Toronto", weekday: "short", month: "short", day: "numeric" });
  // Round 3 (item 3): the exact moment it unlocks (midnight Toronto time) and, on the last day, the hours left
  const hoursLeft = Math.max(1, Math.ceil((torontoMidnightIn(d) - Date.now()) / 3_600_000));
  const when = d <= 1 ? `Everything unlocks tonight at midnight (Toronto time), in about ${hoursLeft} hour${hoursLeft === 1 ? "" : "s"}` : `Everything unlocks on ${ends} at 12:00 am (Toronto time)`;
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
        <div><b>Welcome week · day {Math.min(w.day, target)} of {target}</b><small>{when}</small></div>
      </div>
      <span className="sfwbar"><i style={{ width: `${Math.min(100, Math.round((w.day / target) * 100))}%` }} /></span>
      <p>To keep SMB Circle free of spam, these are limited in your first week:</p>
      <ul className="sflim">
        {LIMITS.map(([what, why]) => <li key={what}><b>{what}</b><small>{why}</small></li>)}
      </ul>
      <p className="sfmut sm" style={{ marginTop: 6 }}><b>Finish early:</b> {both ? `you’ve done both, so it ends after day ${w.fast} instead of day ${w.days}.` : `do both steps and it ends after day ${w.fast} instead of day ${w.days}.`}</p>
      <ul>
        <li className={w.photo ? "ok" : ""}>{w.photo ? <Ic n="check" s={12} /> : <i />}Add a profile photo</li>
        <li className={w.conn ? "ok" : ""}>{w.conn ? <Ic n="check" s={12} /> : <i />}Make one connection</li>
      </ul>
      <span className="sfwlinks"><WhyButton /><Link href="/help/new-member-limits" className="linkbtn">New-member limits in Help</Link></span>
    </div>
  );
}

/** Milliseconds since 1970 of midnight in Toronto, `days` days from today (1 = tonight's midnight). */
function torontoMidnightIn(days: number): number {
  const now = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now).map((p) => [p.type, p.value]));
  const sinceMidnight = ((+parts.hour * 60 + +parts.minute) * 60 + +parts.second) * 1000;
  return now.getTime() - sinceMidnight + days * 86_400_000;
}

/** Round 3 (item 3): a short "You're fully unlocked" card in the days just after Welcome week ends. */
async function JustUnlocked() {
  const { supabase, userId } = await getViewer();
  if (!userId) return null;
  const [{ data: p }, { count: team }] = await Promise.all([
    supabase.from("profiles").select("created_at").eq("id", userId).maybeSingle(),
    supabase.from("team_roles").select("user_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (!p?.created_at || (team ?? 0) > 0) return null;
  const age = (Date.now() - Date.parse(p.created_at)) / 86_400_000;
  // shown from the day it unlocks until one week after joining (Dec 4, SK: was 14 days); the member can close it sooner
  if (age < 2 || age > 7) return null;
  return <UnlockedCard userId={userId} />;
}
