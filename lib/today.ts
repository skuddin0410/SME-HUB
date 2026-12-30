/** Home, "Today": the one task shown first. Order: people waiting, a tax date within two weeks, set-up, then funding. */
export type TodayTask = { title: string; text: string; cta: string; href: string };
export type TodayFacts = { waiting: number | null; next: { t: string; days: number } | null; hasDates: boolean; grants: number };

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const whenText = (days: number) => (days < 0 ? `${plural(-days, "day")} late` : days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

export function todayTask(f: TodayFacts): TodayTask {
  if (f.waiting) return { title: `Reply to ${plural(f.waiting, "customer")}`, text: "They contacted you through SMB Circle and are waiting for an answer.", cta: "Reply now", href: "/leads" };
  if (f.next && f.next.days <= 14) return { title: `Get ready: ${f.next.t}`, text: `Due ${whenText(f.next.days)}.`, cta: "See this deadline", href: "/deadlines" };
  if (!f.hasDates) return { title: "Add your tax dates", text: "Answer five quick questions and we’ll remind you before each one.", cta: "Set up my dates", href: "/deadlines" };
  if (f.grants) return { title: `Check ${plural(f.grants, "funding program")}`, text: "Our team has checked these, and they are open to businesses where you are.", cta: "See my matches", href: "/grants" };
  return { title: "Ask other owners a question", text: "Get answers from people who have been there.", cta: "Ask a question", href: "/feed?compose=question" };
}

/** "Good morning" by Toronto time, as the rest of the site uses. */
export function greeting(now = new Date()) {
  const h = Number(now.toLocaleString("en-US", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
