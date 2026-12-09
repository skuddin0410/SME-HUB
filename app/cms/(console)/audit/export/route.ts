import { requireCms, auditFilters, auditNameFilter, torontoDayBounds, type CmsEvent } from "@/lib/cms";
import { auditFacts, auditSentence, changesOf, mergeAudit } from "@/lib/cms-audit-words";
import { autoTwins, nameKey, resolveNames } from "@/lib/cms-audit-names";

export const dynamic = "force-dynamic";
const MAX = 5000;

/** The Audit log as a CSV file, with the same filters as the page (newest first, at most 5,000 rows). */
export async function GET(req: Request) {
  const { supabase } = await requireCms();
  const f = auditFilters(Object.fromEntries(new URL(req.url).searchParams));
  let query = supabase.from("cms_audit").select("*").order("at", { ascending: false }).limit(MAX);
  if (f.admin) query = query.eq("actor_id", f.admin);
  if (f.entity) query = query.eq("entity", f.entity);
  if (f.kind) query = query.or(`action.eq.${f.kind},action.like.*.${f.kind === "insert" ? "create" : f.kind}`);
  if (f.from) query = query.gte("at", torontoDayBounds(f.from).start);
  if (f.to) query = query.lte("at", torontoDayBounds(f.to).end);
  if (f.q) query = query.or(auditNameFilter(f.q));
  const { data, error } = await query;
  if (error) return new Response("Could not read the audit log.", { status: 500 });
  const raw = (data ?? []) as CmsEvent[];
  const twins = await autoTwins(supabase, raw);
  const shownIds = new Set(raw.map((e) => e.id));
  const events = mergeAudit([...raw, ...twins.filter((t) => !shownIds.has(t.id))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), 30_000).filter((e) => shownIds.has(e.id));
  const recNames = await resolveNames(supabase, events);
  const said = (e: CmsEvent) => { const x = auditSentence(e, recNames.get(nameKey(e)) ?? null); return x.name ? `${x.verb} ${x.name}` : x.verb; };
  const details = (e: CmsEvent) => [...changesOf(e).map((c) => `${c.label}: ${c.from ? `${c.from} → ` : ""}${c.to}`), ...auditFacts(e)].join("; ");
  const ids = [...new Set(events.map((e) => e.actor_id).filter(Boolean))] as string[];
  const { data: who } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map(((who ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name ?? ""]));
  // spreadsheet-safe: quotes doubled, and cells starting with = + - @ are not run as formulas
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", hour12: false });
  const lines = [
    ["Date and time (Toronto)", "Team member", "Team member ID", "What they did", "Record", "Record ID", "Details"].map(cell).join(","),
    ...events.map((e) =>
      [when(e.at), name.get(e.actor_id ?? "") ?? "", e.actor_id ?? "", said(e), e.entity, e.entity_id ?? "", details(e)].map(cell).join(","),
    ),
  ];
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smb-circle-audit-log-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
