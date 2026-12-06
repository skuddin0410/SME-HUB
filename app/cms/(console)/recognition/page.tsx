import Link from "next/link";
import { requireCms } from "@/lib/cms";
import { BTN_OUTLINE, Card, PageHeader, Stat } from "@/components/cms/ui";
import { RecSettingsForm, LevelsEditor, MemberPointsTool, ImportBox, DiscountsBox } from "@/components/cms/recognition-bits";

export const metadata = { title: "Member Recognition" };
export const dynamic = "force-dynamic";

/** Admin → Member Recognition: switch it on or off, edit the 9 levels, adjust or reverse points, import past likes, discounts for rewards. */
export default async function RecognitionAdmin() {
  const { supabase } = await requireCms();
  const [{ data: cfg }, { data: levels }, { data: discounts }, { count: members }, { count: week }] = await Promise.all([
    supabase.from("recognition_settings").select("enabled, leaderboard_on, exclude_staff").eq("id", 1).maybeSingle(),
    supabase.from("recognition_levels").select("level, name, min_points").order("level"),
    supabase.from("recognition_discounts").select("key, label, code, active").order("label"),
    supabase.from("member_recognition").select("member_id", { count: "exact", head: true }).gt("total", 0),
    supabase.from("point_events").select("id", { count: "exact", head: true }).gte("earned_at", new Date(Date.now() - 7 * 864e5).toISOString()),
  ]);
  const s = (cfg ?? { enabled: true, leaderboard_on: true, exclude_staff: true }) as { enabled: boolean; leaderboard_on: boolean; exclude_staff: boolean };
  return (
    <>
      <PageHeader title="Member Recognition" description="Points for helpful contributions, 9 levels, and rewards. One point each time a different member likes a post or comment."
        actions={<><Link href="/leaderboard" className={BTN_OUTLINE}>Open Top Contributors</Link><Link href="/cms/workflows" className={BTN_OUTLINE}>Reward workflows</Link></>} />
      <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Members with points" value={members ?? 0} />
        <Stat label="Points events, last 7 days" value={week ?? 0} />
        <Stat label="Status" value={s.enabled ? "On" : "Off"} tone={s.enabled ? "zinc" : "amber"} />
      </div>
      <Card title="Settings"><RecSettingsForm {...s} /></Card>
      <Card title="Levels">
        <p className="mb-3 text-[0.8125rem] leading-relaxed text-zinc-500">Names and the points needed for each level. Preview first: saving recounts every member quietly (no notices, no repeat rewards).</p>
        <LevelsEditor initial={(levels ?? []) as { level: number; name: string; min_points: number }[]} />
      </Card>
      <Card title="Adjust a member’s points">
        <p className="mb-3 text-[0.8125rem] leading-relaxed text-zinc-500">Add a bonus or take points back. The member sees the reason in My rewards.</p>
        <MemberPointsTool />
      </Card>
      <Card title="Import earlier likes">
        <p className="mb-3 text-[0.8125rem] leading-relaxed text-zinc-500">One time: counts likes from before Member Recognition started, with their original dates. Sends nothing to members. Safe to run twice.</p>
        <ImportBox />
      </Card>
      <Card title="Discounts for rewards">
        <p className="mb-3 text-[0.8125rem] leading-relaxed text-zinc-500">Existing discount codes a workflow can hand out. Codes are only shown to the member who earns them.</p>
        <DiscountsBox initial={(discounts ?? []) as { key: string; label: string; code: string; active: boolean }[]} />
      </Card>
      </div>
    </>
  );
}
