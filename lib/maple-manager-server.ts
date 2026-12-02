import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bizChecks, bizPct } from "@/lib/business-complete";
import { dlGen, torontoToday, type DlCustom, type DlSetup } from "@/lib/deadlines";
import { MANAGER_DEFAULTS, roleOf, type ManagerCfg, type MgrFacts } from "@/lib/maple-manager";
import { mergeSettings } from "@/lib/zip/settings";

/** Update 75: the hub manager's settings from the CMS (hub_settings, key "manager"), laid over the defaults. */
export async function managerCfg(supabase: SupabaseClient): Promise<ManagerCfg> {
  const { data } = await supabase.from("hub_settings").select("value").eq("key", "manager").maybeSingle();
  return mergeSettings(MANAGER_DEFAULTS, (data as { value?: unknown } | null)?.value);
}

type Prof = { id: string; full_name: string | null; avatar_url: string | null; headline: string | null; location: string | null; bio?: string | null; profile_type?: string | null; created_at: string };
type Co = { id: string; slug: string; name: string; logo_url: string | null; cover_url: string | null; about: string | null; hours: Record<string, unknown[]> | null; appointments: boolean | null; social: Record<string, string> | null; website: string | null };

const days = (fromIso: string, toIso: string) => Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86_400_000);

/**
 * The member's own facts for the hub manager, read with their own sign-in, so the database only returns what
 * they may already see. Each part fails on its own: a missing table just leaves that suggestion out.
 */
export async function managerFacts(supabase: SupabaseClient, userId: string, p: Prof): Promise<MgrFacts> {
  const safe = async <T,>(fn: () => PromiseLike<T>, d: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return d;
    }
  };
  const [conns, reqs, details, team, dl, meet] = await Promise.all([
    safe(() => supabase.rpc("connection_count", { member: userId }).then((r) => Number(r.data ?? 0)), 0),
    safe(() => supabase.from("connections").select("requester_id", { count: "exact", head: true }).eq("addressee_id", userId).eq("status", "pending").then((r) => r.count ?? 0), 0),
    safe(() => supabase.rpc("get_profile_details", { p_ids: [userId] }).then((r) => ((r.data ?? []) as { helps_with?: string[] }[])[0]?.helps_with?.length ?? 0), 0),
    safe(
      () => supabase.from("business_team").select("role, company:companies!inner(id, slug, name, logo_url, cover_url, about, hours, appointments, social, website, status)").eq("user_id", userId).in("role", ["owner", "manager"]).neq("company.status", "deleted").limit(1)
        .then((r) => ((r.data ?? []) as unknown as { company: Co }[])[0]?.company ?? null),
      null as Co | null,
    ),
    safe(
      () => Promise.all([
        supabase.from("deadline_settings").select("setup, done").eq("user_id", userId).maybeSingle(),
        supabase.from("deadline_custom").select("id, title, due, rep, note").eq("user_id", userId).order("due").limit(50),
      ]).then(([s, c]) => {
        const row = s.data as { setup: DlSetup | null; done: Record<string, boolean> | null } | null;
        const custom = (c.data ?? []) as DlCustom[];
        if (!row?.setup && !custom.length) return null;
        const today = torontoToday();
        const next = dlGen(row?.setup ?? null, custom, today).find((d) => !row?.done?.[d.key] && d.iso >= today);
        return next ? { title: next.t, days: days(today, next.iso) } : null;
      }),
      null,
    ),
    // Round 3 (item 1): whether the member has said who they want to meet (so Maple stops asking once it's done)
    safe(() => supabase.from("member_matching").select("want_to_meet").eq("member_id", userId).maybeSingle().then((r) => String((r.data as { want_to_meet?: string } | null)?.want_to_meet ?? "").trim()), ""),
  ]);

  let biz: MgrFacts["biz"] = null;
  if (team) {
    const [services, photos, posts, priv] = await Promise.all([
      safe(() => supabase.from("business_services").select("id", { count: "exact", head: true }).eq("company_id", team.id).then((r) => r.count ?? 0), 0),
      safe(() => supabase.from("business_photos").select("id", { count: "exact", head: true }).eq("company_id", team.id).then((r) => r.count ?? 0), 0),
      safe(() => supabase.from("posts").select("id", { count: "exact", head: true }).eq("business_id", team.id).then((r) => r.count ?? 0), 0),
      safe(() => supabase.from("business_private").select("email, phone").eq("company_id", team.id).maybeSingle().then((r) => (r.data ?? {}) as { email?: string | null; phone?: string | null }), {} as { email?: string | null; phone?: string | null }),
    ]);
    const checks = bizChecks({ ...team, services, photos, updates: posts, phone: priv.phone ?? null, email: priv.email ?? null });
    const miss = checks.find((x) => !x.ok);
    const href = (tab: string) => (tab === "updates" ? `/feed?compose=update&as=${team.id}` : `/businesses/mine/${team.slug}?tab=${tab}`);
    biz = { name: team.name, pct: bizPct(checks), next: miss ? { label: miss.label, href: href(miss.tab) } : null };
  }

  return {
    first: (p.full_name ?? "").trim().split(/\s+/)[0] ?? "",
    role: roleOf(p.profile_type, !!team),
    ageDays: Math.max(0, Math.floor((Date.now() - Date.parse(p.created_at)) / 86_400_000)),
    photo: !!p.avatar_url,
    headline: !!p.headline?.trim(),
    city: !!p.location?.trim(),
    bio: !!p.bio?.trim(),
    helps: details,
    conns,
    requests: reqs,
    biz,
    deadline: dl,
    meet,
  };
}
