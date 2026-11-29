import "server-only";
import { requireUser } from "@/lib/hub";
import { loadOwnDetails } from "@/lib/profile-data";
import { getHubSettings } from "@/lib/zip/settings-load";
import { mayCloseAccount } from "@/lib/zip/profile-rules";
import { listSessions } from "@/app/auth/actions";
import { VISIBILITY_FIELDS } from "@/lib/profile-extra";
import { PLAN_INFO, type PlanKey } from "@/lib/billing";
import { DEFAULT_SETTINGS, type MemberSettings } from "@/lib/settings";
import { settingsSections } from "@/lib/settings-nav";
import type { CardStyle } from "@/lib/business-card";
import type { SxData, SxField } from "@/components/zip/settings-x";

// the extra parts members could already restrict, in the design's groups
const EXTRA_GROUP: Record<string, string> = { location: "Business", helps_with: "Work history", needs: "Work history", availability: "Contact", social_links: "Contact", followers: "About" };

/** Everything Settings and privacy shows (also used by Connected apps and Free consultations, Update 36). */
export async function loadSettingsData(): Promise<SxData> {
  const { supabase, userId } = await requireUser();
  const ps = await getHubSettings("profiles");
  const [details, sessions, auth, me, sec, ms, card, off, blocked, mh, wv, unf] = await Promise.all([
    loadOwnDetails(supabase, userId),
    listSessions(),
    supabase.auth.getUser(),
    supabase.from("profiles").select("plan, founding_number, profile_type").eq("id", userId).maybeSingle(),
    supabase.from("user_security").select("email_code").eq("user_id", userId).maybeSingle(),
    supabase.from("member_settings").select("*").eq("member_id", userId).maybeSingle(),
    supabase.from("business_cards").select("style, searchable").eq("member_id", userId).maybeSingle(),
    supabase.from("email_opt_out").select("grp").eq("member_id", userId),
    supabase.from("blocks").select("blocked_id", { count: "exact", head: true }).eq("blocker_id", userId),
    supabase.from("maple_messages").select("id", { count: "exact", head: true }).eq("user_id", userId),
    // Update 61: Verifications and People you unfollowed (null / 0 until migration 0089 is applied)
    supabase.from("work_verifications").select("domain, verified_at").eq("member_id", userId).maybeSingle(),
    supabase.from("unfollows").select("followee_id", { count: "exact", head: true }).eq("follower_id", userId),
  ]);
  const handle = ((await supabase.from("profiles").select("handle").eq("id", userId).maybeSingle()).data as { handle?: string } | null)?.handle;
  const plan = (((me.data as { plan?: string } | null)?.plan as PlanKey) ?? "free") as PlanKey;
  const team = (ps.fields ?? []) as SxField[];
  const vis0 = (details.visibility ?? {}) as Record<string, string>;
  // the team's Details fields (social networks use the older "social links" choice), then the older parts members
  // could restrict. City is always public; it only shows here for a member who had hidden it before.
  const fields: SxField[] = [
    ...team.filter((f) => f.k !== "social"),
    ...VISIBILITY_FIELDS.filter(([k]) => !team.some((f) => f.k === k) && (k !== "location" || (vis0.location && vis0.location !== "public"))).map(([k, l]) => ({
      k,
      l: k === "social_links" ? "Social networks" : l,
      g: EXTRA_GROUP[k] ?? "About",
      vis: "public",
      lock: false,
    })),
  ];
  const pv = (ps as { pv?: { on?: boolean; optout?: boolean } }).pv;
  const data: SxData = {
    email: auth.data.user?.email ?? "",
    planLabel: plan === "free" ? "Free Member" : PLAN_INFO[plan].name,
    founding: (me.data as { founding_number?: number | null } | null)?.founding_number != null,
    sessions,
    twoStep: (sec.data as { email_code?: boolean } | null)?.email_code !== false,
    settings: ms.error ? null : { ...DEFAULT_SETTINGS, ...((ms.data ?? {}) as Partial<MemberSettings>) },
    fields,
    vis: details.visibility ?? {},
    pvSwitch: pv?.on !== false && pv?.optout !== false,
    recordViews: !details.private_browsing,
    blocked: blocked.count ?? 0,
    card: handle && !card.error ? { handle, style: ((card.data as { style?: CardStyle } | null)?.style ?? "classic") as CardStyle, searchable: (card.data as { searchable?: boolean } | null)?.searchable === true } : null,
    forsaleEmails: !((off.data ?? []) as { grp: string }[]).some((r) => r.grp === "forsale"),
    exportData: ps.exportData !== false,
    canClose: mayCloseAccount(ps, plan),
    closeRule: (ps.del as "all" | "free" | "none") ?? "free",
    sections: settingsSections((me.data as { profile_type?: string } | null)?.profile_type === "advisor" || plan === "advisor"),
    profilePath: `/members/${userId}`,
    verified: wv.error ? undefined : wv.data ? { domain: (wv.data as { domain: string }).domain, at: (wv.data as { verified_at: string }).verified_at } : null,
    unfollowed: unf.error ? null : unf.count ?? 0,
    // Update 46: messages with Maple (the earlier Ask the Hub history before migration 0081)
    mapleHistory: mh.error ? ((await supabase.from("ai_asks").select("id", { count: "exact", head: true }).eq("user_id", userId)).count ?? 0) * 2 : mh.count ?? 0,
  };
  return data;
}
