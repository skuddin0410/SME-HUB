/**
 * Update 77: Get unstuck. Shared by the pages, the client parts and the tests.
 * The database (migration 0106) checks every rule again; this only works out what to show.
 */

export const TOPICS = [
  { key: "financing", label: "Business Financing", blurb: "Loans, grants, cash flow and pricing" },
  { key: "tax", label: "Tax & Accounting", blurb: "GST/HST, bookkeeping and filing" },
  { key: "legal", label: "Legal & Compliance", blurb: "Contracts, leases and permits" },
  { key: "ai", label: "AI & Automation", blurb: "Tools that save time" },
  { key: "marketing", label: "Marketing & Growth", blurb: "Customers, reviews and sales" },
  { key: "hr", label: "HR & Talent", blurb: "Hiring, pay and teams" },
  { key: "export", label: "Export & Trade", blurb: "Selling across borders" },
  { key: "esg", label: "Sustainability & ESG", blurb: "Greener and fairer business" },
] as const;
export type TopicKey = (typeof TOPICS)[number]["key"];
export const isTopic = (t: unknown): t is TopicKey => typeof t === "string" && TOPICS.some((x) => x.key === t);
export const topicLabel = (t: string | null | undefined) => TOPICS.find((x) => x.key === t)?.label ?? "";

/** Owner calls: every time is in Toronto time, in a morning (9 to 12) or afternoon (1 to 5) block. */
export const TZ = "America/Toronto";
export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Hours = Record<(typeof DAYS)[number], { am: boolean; pm: boolean }>;
const BLOCKS = [["am", 540, 720], ["pm", 780, 1020]] as const;
const GAP = 10;
const NOTICE_MS = 12 * 3_600_000;
const AHEAD_DAYS = 14;

/** Year, month, day, weekday, hour and minute of an instant in Toronto. */
function parts(t: number) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday) };
}

/** The instant that is `mins` minutes after midnight on a Toronto calendar day (handles daylight saving). */
export function torontoTime(y: number, m: number, d: number, mins: number): number {
  const want = Date.UTC(y, m - 1, d, Math.floor(mins / 60), mins % 60);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = parts(t);
    t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
  }
  return t;
}

/** The Monday (as yyyy-mm-dd) of the Toronto week an instant falls in, like Postgres date_trunc('week'). */
export function weekOf(t: number): string {
  const p = parts(t);
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d));
  day.setUTCDate(day.getUTCDate() - ((p.dow + 6) % 7));
  return day.toISOString().slice(0, 10);
}

/** The open times an owner can be booked at, earliest first. `taken` is [start ISO, minutes] of booked calls. */
export function openSlots(o: { hours: Hours; len: number; perWeek: number; taken: [string, number][] }, now = Date.now(), max = 60): string[] {
  const busy = o.taken.map(([s, mins]) => [new Date(s).getTime(), mins] as const);
  const perWeek = new Map<string, number>();
  for (const [s] of busy) perWeek.set(weekOf(s), (perWeek.get(weekOf(s)) ?? 0) + 1);
  const out: string[] = [];
  const first = parts(now);
  for (let k = 0; k <= AHEAD_DAYS && out.length < max; k++) {
    const day = new Date(Date.UTC(first.y, first.m - 1, first.d + k));
    const [y, m, d] = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()];
    const dk = DAYS[day.getUTCDay()];
    for (const [half, b, e] of BLOCKS) {
      if (!o.hours?.[dk]?.[half]) continue;
      for (let mins = b; mins + o.len <= e; mins += o.len + GAP) {
        const t = torontoTime(y, m, d, mins);
        if (t < now + NOTICE_MS || t > now + AHEAD_DAYS * 86_400_000) continue;
        if ((perWeek.get(weekOf(t)) ?? 0) >= o.perWeek) continue;
        if (busy.some(([s, bm]) => s < t + (o.len + GAP) * 60_000 && s + (bm + GAP) * 60_000 > t)) continue;
        out.push(new Date(t).toISOString());
      }
    }
  }
  return out.slice(0, max);
}

/** "Tue, Dec 8 · 10:00 am" in Toronto time. */
export function slotLabel(iso: string, withDay = true): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-CA", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace("a.m.", "am").replace("p.m.", "pm");
  return withDay ? `${d.toLocaleDateString("en-CA", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" })} · ${time}` : time;
}

export type Peer = {
  id: string; name: string; avatar: string | null; headline: string | null; location: string | null; industry: string | null;
  topics: TopicKey[]; been: string; pitch: string; len: number; perWeek: number; hours: Hours; taken: [string, number][];
};
export type PeerCall = {
  id: string; startsAt: string; minutes: number; topic: string; postId: string | null; status: "booked" | "cancelled"; mine: boolean;
  other: { id: string; name: string; avatar: string | null; headline: string | null }; link: string | null;
};
export const NO_HOURS: Hours = Object.fromEntries(DAYS.map((d) => [d, { am: false, pm: false }])) as Hours;

/** The database's rule messages start with "unstuck: "; members see the rest. */
export const plain = (msg: string) => (msg.startsWith("unstuck: ") ? msg.slice(9).replace(/^./, (c) => c.toUpperCase()) : "That didn’t work. Try again.");
