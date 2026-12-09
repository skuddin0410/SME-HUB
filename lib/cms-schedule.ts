import { zonedToUtc } from "@/lib/events";

/**
 * CMS Phase 6e (Dec 10, SK): scheduling a post from the CMS. Days and times are Toronto time; the list of days starts
 * today, and the database's publishing job (every minute) puts the post out at that time. Pure, so it is tested.
 */

const ZONE = "America/Toronto";
const MAX_DAYS = 90;
const LEAD_MS = 5 * 60_000; // a time must be at least 5 minutes ahead
export const POST_MAX = 3000;

function parts(iso: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" }).formatToParts(new Date(iso));
  return Object.fromEntries(p.map((x) => [x.type, x.value])) as Record<string, string>;
}

/** The next n days in Toronto, starting today. */
export function scheduleDays(nowIso: string, n = 28): { date: string; label: string; day: number; month: string; today: boolean }[] {
  const t = parts(nowIso);
  const start = Date.UTC(+t.year, +t.month - 1, +t.day, 12);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(start + i * 86_400_000);
    const date = d.toISOString().slice(0, 10);
    return {
      date,
      label: d.toLocaleDateString("en-CA", { weekday: "short", timeZone: "UTC" }).replace(".", ""),
      day: d.getUTCDate(),
      month: d.toLocaleDateString("en-CA", { month: "short", timeZone: "UTC" }).replace(".", ""),
      today: i === 0,
    };
  });
}

/** Every half hour from 6:00 am to 10:00 pm; on a day that has started, only the times still ahead. */
export function scheduleTimes(date: string, nowIso: string): string[] {
  const out: string[] = [];
  for (let m = 6 * 60; m <= 22 * 60; m += 30) {
    const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    if (zonedToUtc(date, time, "ET").getTime() >= new Date(nowIso).getTime() + LEAD_MS) out.push(time);
  }
  return out;
}

export type Scheduled = { body: string; visibility: "public" | "members"; at: string };

export function readSchedule(form: FormData, nowIso: string): { ok: Scheduled } | { error: string } {
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write the post first." };
  if (body.length > POST_MAX) return { error: `Keep the post to ${POST_MAX.toLocaleString("en-CA")} characters.` };
  const when = readWhen(form, nowIso);
  if ("error" in when) return when;
  const visibility = form.get("visibility") === "members" ? "members" : "public";
  return { ok: { body, visibility, at: when.at } };
}

/** Just the day and time (for "Change time"). */
export function readWhen(form: FormData, nowIso: string): { at: string } | { error: string } {
  const date = String(form.get("date") ?? "");
  const time = String(form.get("time") ?? "");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return { error: "Pick a day and a time." };
  const at = zonedToUtc(date, time, "ET");
  const now = new Date(nowIso).getTime();
  if (at.getTime() < now + LEAD_MS) return { error: "Pick a time that hasn’t passed yet." };
  if (at.getTime() > now + MAX_DAYS * 86_400_000) return { error: `Pick a day within the next ${MAX_DAYS} days.` };
  return { at: at.toISOString() };
}

/** "Fri, Dec 11 at 9:00 am ET" */
export function goesOut(iso: string): string {
  const p = parts(iso);
  const h = +p.hour % 24;
  const month = new Date(iso).toLocaleDateString("en-CA", { month: "short", timeZone: ZONE }).replace(".", "");
  return `${p.weekday.replace(".", "")}, ${month} ${+p.day} at ${h % 12 || 12}:${p.minute} ${h < 12 ? "am" : "pm"} ET`;
}
