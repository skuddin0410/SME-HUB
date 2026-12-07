import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { SettingsForm } from "@/components/zip/settings-ui";
import { ManagerBody, type NudgeStat } from "@/components/maple/manager-settings";
import { managerCfg } from "@/lib/maple-manager-server";

export const metadata = { title: "Maple hub manager | SMB Circle team", robots: { index: false } };

/** Update 75: how Maple, the hub manager, behaves, and whether its suggestions help (last 30 days). */
export default async function MapleManagerPage() {
  const { supabase, gate } = await teamViewer("Maple hub manager");
  if (gate) return gate;
  const [cfg, stats] = await Promise.all([
    managerCfg(supabase),
    supabase.rpc("maple_nudge_stats", { p_days: 30 }).then((r) => (r.error ? null : ((r.data ?? []) as NudgeStat[])), () => null),
  ]);
  return (
    <TeamWrap>
      <TeamHead title="Maple hub manager" text="Maple watches for what would help each member most and suggests it, with the reason. It only advises: members decide, and Maple never posts, messages or changes anything. Press Save changes when you are done." />
      <SettingsForm pageKey="manager" initial={cfg}><ManagerBody stats={stats} /></SettingsForm>
    </TeamWrap>
  );
}
