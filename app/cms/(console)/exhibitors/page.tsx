import Link from "next/link";
import { requireCms, isUuid, fmtDate } from "@/lib/cms";
import { Badge, Card, Empty, PageHeader, SELECT, TABLE, TD, TD_ACT, TH, TH_ACT, TR, BTN_OUTLINE } from "@/components/cms/ui";
import { AddExhibitor, ExhibitorActions, ShowGroupPicker } from "@/components/cms/workflow-bits";

export const metadata = { title: "Exhibitors" };

type Row = { company_id: string; status: string; booth: string; confirmed_at: string | null; contact_id: string | null;
  company: { id: string; name: string; slug: string; owner: { full_name: string } | null } | null; contact: { full_name: string } | null };

/** The events team confirms exhibitors for a show here. Confirming starts the exhibitor workflows. */
export default async function Exhibitors({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const { supabase } = await requireCms("content");
  const [{ data: evs }, { data: groups }] = await Promise.all([
    supabase.from("hub_events").select("id, title, starts_at, exhibitor_group_id, type, flagship").order("starts_at", { ascending: false, nullsFirst: false }).limit(200),
    supabase.from("groups").select("id, name").order("name").limit(300),
  ]);
  const events = (evs ?? []) as { id: string; title: string; starts_at: string | null; exhibitor_group_id: string | null; type: string; flagship: boolean }[];
  const cur = events.find((e) => e.id === show) ?? events.find((e) => e.flagship) ?? events.find((e) => e.type === "Conference") ?? events[0];
  let rows: Row[] = [];
  if (cur && isUuid(cur.id)) {
    const { data } = await supabase.from("show_exhibitors")
      .select("company_id, status, booth, confirmed_at, contact_id, company:companies!show_exhibitors_company_id_fkey(id, name, slug, owner:profiles!companies_owner_id_fkey(full_name)), contact:profiles!show_exhibitors_contact_id_fkey(full_name)")
      .eq("event_id", cur.id).order("created_at");
    rows = (data ?? []) as unknown as Row[];
  }
  return (
    <>
      <PageHeader title="Exhibitors" description="Confirm the businesses exhibiting at a show. Each business has one designated contact, so a team of four gets one set of instructions." />
      {!cur ? <Card><Empty>No events yet.</Empty></Card> : (
        <>
          <form className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">Show
              <select name="show" defaultValue={cur.id} className={SELECT}>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
            <button className={BTN_OUTLINE}>Open</button>
            <Link href={`/cms/workflows/history?event=${cur.id}`} className={BTN_OUTLINE}>What the workflows did</Link>
          </form>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21.25rem]">
            <Card flush>
              {rows.length === 0 ? <Empty>No exhibitors for {cur.title} yet.</Empty> : (
                <table className={TABLE}>
                  <thead><tr><th className={TH}>Business</th><th className={TH}>Designated contact</th><th className={TH}>Status</th><th className={TH_ACT}>Actions</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.company_id} className={TR}>
                      <td className={TD}><Link href={`/cms/workflows/history?company=${r.company_id}`} className="font-semibold text-zinc-900 hover:underline">{r.company?.name}</Link></td>
                      <td className={`${TD} text-zinc-700`}>{r.contact?.full_name ?? r.company?.owner?.full_name ?? "—"}{!r.contact_id && <span className="block text-[0.75rem] text-zinc-400">The owner</span>}</td>
                      <td className={TD}><Badge tone={r.status === "confirmed" ? "green" : r.status === "cancelled" ? "rose" : "zinc"}>{r.status === "confirmed" ? "Confirmed" : r.status === "cancelled" ? "Cancelled" : "Pending"}</Badge>{r.confirmed_at && <span className="block text-[0.75rem] text-zinc-500">{fmtDate(r.confirmed_at)}</span>}</td>
                      <td className={TD_ACT}><ExhibitorActions eventId={cur.id} companyId={r.company_id} status={r.status} /></td>
                    </tr>))}</tbody>
                </table>
              )}
            </Card>
            <div className="flex flex-col gap-4">
              <Card title="Add an exhibitor"><AddExhibitor eventId={cur.id} /></Card>
              <Card><ShowGroupPicker eventId={cur.id} groupId={cur.exhibitor_group_id} groups={(groups ?? []) as { id: string; name: string }[]} /></Card>
            </div>
          </div>
        </>
      )}
    </>
  );
}
