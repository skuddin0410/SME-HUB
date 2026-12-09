/** CMS Phase 2 (Dec 9, SK): how the Grants list judges "Last checked" and "Closes on". */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * "Last checked" is typed by hand ("Nov 2026", "November 2026", "2026-11-03"). Read it as a date (the 1st of the month
 * when only a month is given); null when it can't be read.
 */
export function checkedDate(text: string | null | undefined): Date | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(t);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, iso[3] ? +iso[3] : 1));
  const my = /^([a-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(t);
  if (my && MONTHS.includes(my[1])) return new Date(Date.UTC(+my[2], MONTHS.indexOf(my[1]), 1));
  return null;
}

/** Older than 90 days, or unreadable: the team should look at the program again. */
export function checkedStale(text: string | null | undefined, today = new Date()): boolean {
  const d = checkedDate(text);
  if (!d) return true;
  return today.getTime() - d.getTime() > 90 * 86_400_000;
}

/** Today's date in Toronto, as YYYY-MM-DD (programs close at the end of their day there). */
export function torontoToday(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
}

/** "shown", "hidden" (switched off) or "closed" (past its Closes on date). */
export function grantState(active: boolean, closesOn: string | null | undefined, today = torontoToday()): "shown" | "hidden" | "closed" {
  if (!active) return "hidden";
  if (closesOn && closesOn < today) return "closed";
  return "shown";
}
