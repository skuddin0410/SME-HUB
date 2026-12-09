import { requireCms, isUuid } from "@/lib/cms";
import { toCsv } from "@/lib/cms-members";
import type { Registration } from "@/lib/cms-events";

const toronto = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "short", timeStyle: "short" }) : "");

/** CMS Phase 5a (Dec 9, SK): an event's registrations as a spreadsheet (Export CSV on the Registrations tab). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response("That event could not be found.", { status: 404 });
  const { supabase } = await requireCms("content");
  const [{ data: ev }, { data, error }] = await Promise.all([
    supabase.from("hub_events").select("slug").eq("id", id).maybeSingle(),
    supabase.rpc("cms_event_registrations", { p_event: id }),
  ]);
  if (!ev) return new Response("That event could not be found.", { status: 404 });
  if (error) return new Response("The export couldn't be made. Try again.", { status: 500 });
  const rows = (data ?? []) as Registration[];
  const csv = toCsv(
    ["Name", "Email", "Headline", "Registered (Toronto time)", "Checked in", "Checked in at (Toronto time)"],
    rows.map((r) => [r.full_name, r.email, r.headline, toronto(r.registered_at), r.checked_in_at ? "Yes" : "No", toronto(r.checked_in_at)]),
  );
  await supabase.rpc("cms_log", { p_action: "event.export", p_entity: "hub_events", p_entity_id: id, p_data: { count: rows.length } });
  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="registrations-${(ev as { slug: string }).slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
