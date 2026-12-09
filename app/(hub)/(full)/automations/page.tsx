import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { SettingsForm } from "@/components/zip/settings-ui";
import { AutomationsBody } from "@/components/zip/settings-pages";
import { loadSettings } from "@/lib/zip/settings-load";

export const metadata = { title: "Automations", robots: { index: false } };

export default async function Page() {
  const { supabase, gate } = await teamViewer("Automations");
  if (gate) return gate;
  const initial = await loadSettings(supabase, "automations");
  return (
    <TeamWrap>
      <TeamHead title="Automations" text="Set it up once and SMB Circle does the follow-up for you: welcomes, reminders and win-backs run in Workflows, and scheduled posts in Posts → Scheduled." />
      <SettingsForm pageKey="automations" initial={initial}><AutomationsBody /></SettingsForm>
    </TeamWrap>
  );
}
