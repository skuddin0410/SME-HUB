/** Home: up to three things worth doing now, most urgent first, after anything already done (so the list never starts at zero). */
export type TodayItem = { key: string; title: string; text: string; cta: string; href: string; done?: boolean };
export type TodayFacts = { profileDone: boolean; waiting: number | null; next: { t: string; days: number } | null; hasDates: boolean; grants: number; hasBusiness: boolean };

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const whenText = (days: number) => (days < 0 ? `${plural(-days, "day")} late` : days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

export function todayList(f: TodayFacts): TodayItem[] {
  const open: TodayItem[] = [];
  if (f.waiting) open.push({ key: "reply", title: `Reply to ${plural(f.waiting, "customer")}`, text: "They are waiting for your answer.", cta: "Reply", href: "/leads" });
  if (f.next && f.next.days <= 45) open.push({ key: "date", title: f.next.t, text: `Due ${whenText(f.next.days)}.`, cta: "See date", href: "/deadlines" });
  if (!f.hasDates) open.push({ key: "setup", title: "Add your tax dates", text: "Five quick questions. We remind you after that.", cta: "Set up", href: "/deadlines" });
  if (!f.profileDone) open.push({ key: "profile", title: "Finish your profile", text: "Complete profiles show up in search.", cta: "Finish", href: "/profile/edit" });
  if (f.grants) open.push({ key: "grants", title: `Check ${plural(f.grants, "funding program")}`, text: "Checked by our team and open where you are.", cta: "Check", href: "/grants" });
  if (!f.hasBusiness) open.push({ key: "business", title: "List your business", text: "Free, and buyers can find you.", cta: "List it", href: "/businesses/new" });
  open.push({ key: "ask", title: "Ask other owners a question", text: "Get answers from people who have been there.", cta: "Ask", href: "/feed?compose=question" });
  const done: TodayItem[] = f.profileDone ? [{ key: "profile", title: "Your profile is complete", text: "", cta: "", href: "/profile/edit", done: true }] : [];
  return [...done, ...open.slice(0, 3)];
}

/** "Good morning" by Toronto time, as the rest of the site uses. */
export function greeting(now = new Date()) {
  const h = Number(now.toLocaleString("en-US", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
