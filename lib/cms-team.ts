import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type TeamPerson = { id: string; name: string; role: string };

/** CMS Phase 6b: the people inbox items can be given to (everyone on the team), by name. */
export async function teamPeople(supabase: SupabaseClient): Promise<TeamPerson[]> {
  const { data: roles } = await supabase.from("team_roles").select("user_id, role");
  const list = (roles ?? []) as { user_id: string; role: string }[];
  if (!list.length) return [];
  const { data: names } = await supabase.from("profiles").select("id, full_name").in("id", list.map((r) => r.user_id));
  const nameOf = new Map(((names ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name || "Team member"]));
  return list.map((r) => ({ id: r.user_id, name: nameOf.get(r.user_id) ?? "Team member", role: r.role })).sort((a, b) => a.name.localeCompare(b.name));
}
