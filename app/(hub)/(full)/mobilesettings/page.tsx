import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";
import { MobileSettingsBody } from "@/components/zip/mobile-settings";

export const metadata = { title: "Mobile app settings", robots: { index: false } };

/** Update 49: what the SMB Circle app shows. Saved in hub_settings ('mobile'); the app reads it on every launch. */
export default async function Page() {
  const { supabase, gate } = await teamViewer("Mobile app settings");
  if (gate) return gate;
  const [{ data }, events, courses, groups, stores] = await Promise.all([
    supabase.from("hub_settings").select("value").eq("key", "mobile").maybeSingle(),
    supabase.from("hub_events").select("slug, title").eq("status", "published").order("starts_at", { ascending: true }).limit(60),
    supabase.from("courses").select("slug, title").eq("status", "published").order("title").limit(60),
    supabase.from("groups").select("slug, name").order("name").limit(100),
    supabase.from("store_products").select("id, kind, apple_id, google_id, active"),
  ]);
  return (
    <TeamWrap>
      <TeamHead title="Mobile app settings"
        text="Arrange the app's tabs, add links and pages to the More menu, and build pages from Hub content. Each section reads live Hub content, so an edit to an event, course or group shows in the app too. Press Save changes when you are done." />
      <MobileSettingsBody
        initial={(data?.value as Record<string, unknown>) ?? {}}
        choices={{
          events: (events.data ?? []).map((e) => [e.slug as string, e.title as string]),
          courses: (courses.data ?? []).map((c) => [c.slug as string, c.title as string]),
          groups: (groups.data ?? []).map((g) => [g.slug as string, g.name as string]),
        }}
        storeProducts={(stores.data ?? []) as { id: string; kind: string; apple_id: string | null; google_id: string | null; active: boolean }[]}
      />
    </TeamWrap>
  );
}
