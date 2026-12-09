import { requireCms, type CmsUser } from "@/lib/cms";
import { bulkIds } from "@/lib/cms-business-status";
import { toCsv } from "@/lib/cms-members";
import { MEMBER_TYPES } from "@/lib/hub";

/** Dec 9 (SK): "Export CSV" on the Members list: the ticked members as a spreadsheet. Admins only. */
export async function POST(req: Request) {
  const { supabase } = await requireCms();
  const form = await req.formData();
  const ids = new Set(bulkIds(form.getAll("ids")));
  if (!ids.size) return new Response("Tick at least one member first.", { status: 400 });

  const found: CmsUser[] = [];
  for (let offset = 0; found.length < ids.size; offset += 1000) {
    const { data, error } = await supabase.rpc("cms_users", { p_demo: "all", p_limit: 1000, p_offset: offset });
    if (error) return new Response("The export couldn't be made. Try again.", { status: 500 });
    const rows = (data ?? []) as CmsUser[];
    found.push(...rows.filter((r) => ids.has(r.id)));
    if (rows.length < 1000) break;
  }

  const csv = toCsv(
    ["Name", "Email", "Headline", "City", "Plan", "Status", "Role", "Demo", "Email confirmed", "Joined", "Last sign-in", "Posts", "Connections"],
    found.map((m) => [
      m.full_name,
      m.email,
      m.headline,
      m.location,
      MEMBER_TYPES[m.member_type] ?? m.member_type,
      m.status === "suspended" ? "Suspended" : "Active",
      m.role === "admin" ? "Admin" : "Member",
      m.is_sample ? "Yes" : "No",
      m.email_confirmed_at ? "Yes" : "No",
      m.created_at?.slice(0, 10),
      m.last_sign_in_at?.slice(0, 10) ?? "Never",
      m.posts,
      m.connections,
    ]),
  );
  await supabase.rpc("cms_log", { p_action: "member.export", p_entity: "profiles", p_entity_id: "00000000-0000-0000-0000-000000000000", p_data: { count: found.length } });
  const day = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smb-circle-members-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
