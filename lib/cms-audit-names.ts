import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid, type CmsEvent } from "@/lib/cms-format";
import { storedName } from "@/lib/cms-audit-words";

/**
 * CMS Phase 6a (Dec 9, SK): names for audit entries that didn't store one ("Delete groups 3f2a91c0"). First the
 * record as it is now; if it is gone, the name in the database's own automatic entry for it; else "(no longer exists)".
 */

const snippet = (t: unknown) => {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  return s ? `“${s.length > 40 ? `${s.slice(0, 38)}…` : s}”` : "";
};

const SOURCES: Record<string, { table: string; col: string; key?: string }> = {
  profiles: { table: "profiles", col: "full_name" },
  team_roles: { table: "profiles", col: "full_name" },
  groups: { table: "groups", col: "name" },
  companies: { table: "companies", col: "name" },
  hub_events: { table: "hub_events", col: "title" },
  courses: { table: "courses", col: "title" },
  help_articles: { table: "help_articles", col: "title" },
  grant_programs: { table: "grant_programs", col: "name" },
};

export const nameKey = (e: Pick<CmsEvent, "entity" | "entity_id">) => `${e.entity}:${e.entity_id ?? ""}`;

export async function resolveNames(supabase: SupabaseClient, events: CmsEvent[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const want = new Map<string, Set<string>>();
  for (const e of events) {
    const n = storedName(e);
    if (n) { names.set(nameKey(e), n); continue; }
    if (!e.entity_id || !isUuid(e.entity_id)) continue;
    if (!want.has(e.entity)) want.set(e.entity, new Set());
    want.get(e.entity)!.add(e.entity_id);
  }
  // 1. as the records are now
  await Promise.all([...want.entries()].map(async ([entity, set]) => {
    const ids = [...set].filter((id) => !names.has(`${entity}:${id}`));
    if (!ids.length) return;
    if (entity === "posts" || entity === "comments") {
      const { data } = await supabase.from(entity).select("id, body, author:profiles!" + (entity === "posts" ? "posts" : "comments") + "_author_id_fkey(full_name)").in("id", ids);
      for (const r of (data ?? []) as unknown as { id: string; body: string; author: { full_name: string | null } | null }[]) {
        names.set(`${entity}:${r.id}`, [snippet(r.body), r.author?.full_name ? `by ${r.author.full_name}` : ""].filter(Boolean).join(" ") || "(no text)");
      }
      return;
    }
    const src = SOURCES[entity];
    if (!src) return;
    const { data } = await supabase.from(src.table).select(`id, ${src.col}`).in("id", ids);
    for (const r of (data ?? []) as unknown as Record<string, string>[]) if (r[src.col]) names.set(`${entity}:${r.id}`, r[src.col]);
  }));
  // 2. gone: the name the database kept in its own entry for that record
  const missing = [...want.entries()].flatMap(([entity, set]) => [...set].filter((id) => !names.has(`${entity}:${id}`)).map((id) => ({ entity, id })));
  if (missing.length) {
    const { data } = await supabase.from("cms_events").select("entity, entity_id, data").eq("source", "cms").in("entity_id", [...new Set(missing.map((m) => m.id))]).eq("data->>auto", "true").order("at", { ascending: false }).limit(500);
    for (const r of (data ?? []) as Pick<CmsEvent, "entity" | "entity_id" | "data">[]) {
      const key = nameKey(r);
      if (names.has(key)) continue;
      const row = (r.data.row ?? {}) as Record<string, unknown>;
      const n = storedName({ ...(r as CmsEvent), data: { row } }) ?? (row.body ? snippet(row.body) : null);
      if (n) names.set(key, n);
    }
    for (const m of missing) if (!names.has(`${m.entity}:${m.id}`)) names.set(`${m.entity}:${m.id}`, "(no longer exists)");
  }
  return names;
}

/** The automatic entries the Audit log view folds into a team entry (they hold the field changes). */
export async function autoTwins(supabase: SupabaseClient, events: CmsEvent[]): Promise<CmsEvent[]> {
  const ids = [...new Set(events.filter((e) => e.data.auto !== true && e.entity_id).map((e) => e.entity_id!))];
  if (!ids.length) return [];
  const from = new Date(Math.min(...events.map((e) => Date.parse(e.at))) - 60_000).toISOString();
  const to = new Date(Math.max(...events.map((e) => Date.parse(e.at))) + 60_000).toISOString();
  const { data } = await supabase.from("cms_events").select("*").eq("source", "cms").eq("data->>auto", "true").in("entity_id", ids).gte("at", from).lte("at", to).limit(1000);
  return (data ?? []) as CmsEvent[];
}
