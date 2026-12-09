/** CMS Phase 2 (Dec 9, SK): what the Members list can do to many members at once, and the pieces it needs. */

export const SUSPEND_REASONS = [
  "Spam or fake account",
  "Scam or misleading offers",
  "Harassment or abuse",
  "Broke the community guidelines",
  "Asked to close the account",
  "Other",
] as const;

export const BULK_MEMBER_ACTIONS = ["suspend", "plan", "demo", "undemo", "delete", "export"] as const;
export type BulkMemberAction = (typeof BULK_MEMBER_ACTIONS)[number];
export const isBulkMemberAction = (v: unknown): v is BulkMemberAction => typeof v === "string" && (BULK_MEMBER_ACTIONS as readonly string[]).includes(v);

/** The demo filter on the Members list: real members by default. */
export type DemoFilter = "" | "all" | "only";
export const demoFilter = (v: unknown): DemoFilter => (v === "all" || v === "only" ? v : "");

/** The reason line the member reads: the reason, then the team's note if there is one. */
export function suspendText(reason: string | null | undefined, note: string | null | undefined): string {
  const r = (reason ?? "").trim();
  const n = (note ?? "").trim();
  if (r && n) return `${r}. ${n}`;
  return r || n;
}

/** One CSV cell: quoted when it holds a comma, quote or line break; a leading = + - @ is defused so a spreadsheet can't run it. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(head: string[], rows: unknown[][]): string {
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
