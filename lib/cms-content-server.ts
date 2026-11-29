import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContentKind } from "@/lib/cms-content";

/** Choices read from other tables (for example the Help topics), for the form's drop-downs. */
export async function loadOptions(supabase: SupabaseClient, k: ContentKind): Promise<Record<string, [string, string][]>> {
  const out: Record<string, [string, string][]> = {};
  await Promise.all(
    k.fields.filter((f) => f.optionsFrom).map(async (f) => {
      const o = f.optionsFrom!;
      const { data } = await supabase.from(o.table).select(`${o.value}, ${o.label}`).order(o.label).limit(500);
      out[f.key] = ((data ?? []) as unknown as Record<string, string>[]).map((r) => [String(r[o.value]), String(r[o.label])]);
    }),
  );
  return out;
}
