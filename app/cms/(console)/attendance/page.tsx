import { requireCms } from "@/lib/cms";
import { BTN_OUTLINE, Card, Empty, PageHeader, SELECT, TABLE, TD, TH, TR } from "@/components/cms/ui";
import { AttendanceBox } from "@/components/cms/workflow-bits";

export const metadata = { title: "Attendance" };

/** Tick who came to an event. Workflows use it (feedback for attendees, a replay for absentees, rewards). */
export default async function Attendance({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const { event } = await searchParams;
  const { supabase } = await requireCms("content");
  const { data: evs } = await supabase.from("hub_events").select("id, title, starts_at").not("starts_at", "is", null).lte("starts_at", new Date(Date.now() + 86400_000).toISOString()).order("starts_at", { ascending: false }).limit(100);
  const events = (evs ?? []) as { id: string; title: string; starts_at: string }[];
  const cur = events.find((e) => e.id === event) ?? events[0];
  let regs: { user_id: string; profile: { full_name: string } | null }[] = [];
  let came = new Set<string>();
  if (cur) {
    const [{ data: r }, { data: a }] = await Promise.all([
      supabase.from("event_rsvps").select("user_id, profile:profiles!event_rsvps_user_id_fkey(full_name)").eq("event_id", cur.id).limit(2000),
      supabase.from("event_attendance").select("user_id").eq("event_id", cur.id).limit(2000),
    ]);
    regs = (r ?? []) as unknown as typeof regs;
    came = new Set(((a ?? []) as { user_id: string }[]).map((x) => x.user_id));
  }
  return (
    <>
      <PageHeader title="Attendance" description="Confirm who attended. Changes save as you tick." />
      {!cur ? <Card><Empty>No events have started yet.</Empty></Card> : (
        <>
          <form className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">Event
              <select name="event" defaultValue={cur.id} className={SELECT}>{events.map((e) => <option key={e.id} value={e.id}>{e.title} · {new Date(e.starts_at).toLocaleDateString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium" })}</option>)}</select></label>
            <button className={BTN_OUTLINE}>Open</button>
          </form>
          <Card flush>
            {regs.length === 0 ? <Empty>Nobody registered.</Empty> : (
              <table className={TABLE}>
                <thead><tr><th className={TH}>Attended</th><th className={TH}>Member</th></tr></thead>
                <tbody>{regs.map((r) => (
                  <tr key={r.user_id} className={TR}><td className={`${TD} w-24`}><AttendanceBox eventId={cur.id} userId={r.user_id} attended={came.has(r.user_id)} /></td><td className={TD}>{r.profile?.full_name || "Member"}</td></tr>))}</tbody>
              </table>
            )}
          </Card>
          <p className="text-[0.8125rem] text-zinc-500">{came.size} of {regs.length} marked as attended.</p>
        </>
      )}
    </>
  );
}
