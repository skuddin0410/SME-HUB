/** Member Recognition (Dec 5, SK): shapes shared by the profile section, My rewards, the leaderboard and the admin. */
export type RecProfile = {
  level: number; name: string; points: number; next: string | null; next_at: number | null; to_next: number | null; pct: number;
  badges: { label: string; at: string }[]; perks: { title: string; href: string | null; kind: string }[] | null; hidden_ranking: boolean | null;
};
export type LevelOf = { member_id: string; level: number; name: string };
export type Period = "7d" | "30d" | "all";
export const PERIODS: [Period, string][] = [["7d", "Last 7 days"], ["30d", "Last 30 days"], ["all", "All time"]];
export type BoardRow = { rank: number; member_id: string; full_name: string; avatar_url: string | null; headline: string; points: number; is_me: boolean };
export type HistoryRow = { id: string; points: number; source: string; reason: string; earned_at: string; item_type: "post" | "comment" | null; item_id: string | null; liker: string | null };

export const SOURCE_LABEL: Record<string, string> = { like: "Like", import: "Earlier like", staff: "From the team", reversal: "Correction", workflow: "Milestone reward" };

/** "4 more points to Contributor", or the top level. */
export function progressText(p: Pick<RecProfile, "to_next" | "next" | "name">): string {
  if (!p.next || p.to_next === null) return `${p.name} is the top level`;
  return `${p.to_next} more point${p.to_next === 1 ? "" : "s"} to ${p.next}`;
}

/** Attach each author's level to rows that have an author (posts, comments). Quietly does nothing if the database is older. */
export async function withLevels<T extends { author: { id: string } & Record<string, unknown> }>(
  supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
  rows: T[],
): Promise<T[]> {
  const ids = [...new Set(rows.map((r) => r.author?.id).filter((x): x is string => !!x))];
  if (!ids.length) return rows;
  const { data, error } = await supabase.rpc("rec_levels_of", { p_ids: ids });
  if (error || !Array.isArray(data)) return rows;
  const by = new Map((data as LevelOf[]).map((l) => [l.member_id, l]));
  return rows.map((r) => (r.author?.id && by.has(r.author.id) ? { ...r, author: { ...r.author, level: by.get(r.author.id)!.level, levelName: by.get(r.author.id)!.name } } : r));
}
