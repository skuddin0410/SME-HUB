import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { BotdTeam } from "@/components/zip/botd-team";

export const metadata = { title: "Business of the Day", robots: { index: false } };

/** Update 72: the Hub team picks each day's Business of the Day; days with no pick are chosen automatically. */
export default async function Page() {
  const { supabase, gate } = await teamViewer("Business of the Day");
  if (gate) return gate;
  const { data: todayRaw } = await supabase.rpc("motd_today");
  const today = typeof todayRaw === "string" ? todayRaw : new Date().toISOString().slice(0, 10);
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * 864e5).toISOString().slice(0, 10);
  const [{ data: rows }, { data: cands }] = await Promise.all([
    supabase.from("business_of_day").select("day, company_id, picked_by, company:companies(name, slug)").gte("day", from).order("day", { ascending: true }),
    supabase
      .from("companies")
      .select("id, name, category, city, province, description, owner:profiles!companies_owner_id_fkey(status)")
      .eq("status", "published")
      .eq("claimable", false)
      .not("logo_url", "is", null)
      .neq("category", "")
      .neq("city", "")
      .order("name")
      .limit(500),
  ]);
  const R = (rows ?? []) as unknown as { day: string; company_id: string; picked_by: string | null; company: { name: string; slug: string } | null }[];
  const last = new Map<string, string>();
  for (const r of R) if (r.day < today) last.set(r.company_id, r.day);
  type C = { id: string; name: string; category: string; city: string; province: string; description: string; owner: { status: string } | null };
  // the same test as the automatic choice: a description of at least 20 characters and an active owner
  const ready = ((cands ?? []) as unknown as C[]).filter((c) => (c.description ?? "").trim().length >= 20 && c.owner?.status === "active");
  return (
    <TeamWrap>
      <TeamHead title="Business of the Day" text="Pick which business is featured on Home each day, under Entrepreneur of the Day. Days you leave empty are chosen automatically." />
      <BotdTeam
        today={today}
        rows={R.map((r) => ({ day: r.day, company_id: r.company_id, slug: r.company?.slug ?? "", name: r.company?.name ?? "A business", auto: !r.picked_by }))}
        candidates={ready.map((c) => ({ id: c.id, name: c.name, headline: [c.category, [c.city, c.province].filter(Boolean).join(", ")].filter(Boolean).join(" · "), last: last.get(c.id) ?? null }))}
      />
    </TeamWrap>
  );
}
