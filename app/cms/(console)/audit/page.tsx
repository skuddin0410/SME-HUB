import Link from "next/link";
import { Download } from "lucide-react";
import { requireCms, pageOf, rangeOf, withParams, auditFilters, auditNameFilter, auditNoun, torontoDayBounds, type AuditSp, type CmsEvent } from "@/lib/cms";
import { mergeAudit } from "@/lib/cms-audit-words";
import { AuditRow } from "@/components/cms/audit-row";
import { autoTwins, nameKey, resolveNames } from "@/lib/cms-audit-names";
import { peopleFor } from "@/components/cms/activity";
import { BTN_OUTLINE, Card, Empty, Filters, INPUT, PageHeader, Pager, SELECT, TABLE, TH } from "@/components/cms/ui";

export const metadata = { title: "Audit log" };
const SIZE = 50;

export default async function CmsAudit({ searchParams }: { searchParams: Promise<AuditSp> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const f = auditFilters(sp);
  const { supabase } = await requireCms();

  let query = supabase.from("cms_audit").select("*", { count: "exact" }).order("at", { ascending: false }).range(...rangeOf(page, SIZE));
  if (f.admin) query = query.eq("actor_id", f.admin);
  if (f.entity) query = query.eq("entity", f.entity);
  if (f.kind) query = query.or(`action.eq.${f.kind},action.like.*.${f.kind === "insert" ? "create" : f.kind}`);
  // dates are the team's day in Toronto
  if (f.from) query = query.gte("at", torontoDayBounds(f.from).start);
  if (f.to) query = query.lte("at", torontoDayBounds(f.to).end);
  if (f.q) query = query.or(auditNameFilter(f.q));
  const [{ data, error, count }, team, entities] = await Promise.all([
    query,
    supabase.from("team_roles").select("user_id, role"),
    supabase.rpc("cms_audit_entities"),
  ]);
  if (error) throw new Error(error.message);
  const raw = (data ?? []) as CmsEvent[];
  // CMS Phase 6a: one line per change, with the field changes the database recorded, and names instead of ids
  const twins = await autoTwins(supabase, raw);
  const shownIds = new Set(raw.map((e) => e.id));
  const events = mergeAudit([...raw, ...twins.filter((t) => !shownIds.has(t.id))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), 30_000)
    .filter((e) => shownIds.has(e.id));
  const recNames = await resolveNames(supabase, events);
  const roles = (team.data ?? []) as { user_id: string; role: string }[];
  const [people, names] = await Promise.all([
    peopleFor(supabase, events),
    roles.length ? supabase.from("profiles").select("id, full_name").in("id", roles.map((r) => r.user_id)) : Promise.resolve({ data: [] }),
  ]);
  const nameOf = new Map(((names.data ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  const admins = roles.map((t) => ({ id: t.user_id, name: nameOf.get(t.user_id) || "Team member", role: t.role })).sort((a, b) => a.name.localeCompare(b.name));
  const tables = ((entities.data ?? []) as { entity: string }[]).map((r) => r.entity);
  const params = { admin: f.admin, entity: f.entity, kind: f.kind, from: f.from, to: f.to, q: f.q };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change a team member made: in the CMS, on the hub's team pages, and to SMB Circle's settings. Date and time are Toronto time. Entries cannot be edited or deleted."
        actions={
          <Link href={withParams("/cms/audit/export", params)} className={BTN_OUTLINE} prefetch={false}>
            <Download className="h-4 w-4" /> Download CSV
          </Link>
        }
      />
      <Filters reset="/cms/audit">
        <select name="admin" defaultValue={f.admin} aria-label="Team member" className={SELECT}>
          <option value="">Every team member</option>
          {admins.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.role})</option>)}
        </select>
        <select name="entity" defaultValue={f.entity} aria-label="What" className={SELECT}>
          <option value="">Everything</option>
          {tables.map((t) => <option key={t} value={t}>{auditNoun(t).replace(/^./, (c) => c.toUpperCase())}</option>)}
        </select>
        <select name="kind" defaultValue={f.kind} aria-label="Kind of change" className={SELECT}>
          <option value="">Added, changed or deleted</option>
          <option value="insert">Added</option>
          <option value="update">Changed</option>
          <option value="delete">Deleted</option>
        </select>
        <input name="q" defaultValue={f.q} placeholder="Search a name" aria-label="Search a name" className={`${INPUT} w-48`} />
        <label className="flex items-center gap-1.5 text-[0.8438rem] text-zinc-600">From <input type="date" name="from" defaultValue={f.from} className={INPUT} /></label>
        <label className="flex items-center gap-1.5 text-[0.8438rem] text-zinc-600">To <input type="date" name="to" defaultValue={f.to} className={INPUT} /></label>
      </Filters>
      <Card flush>
        {events.length === 0 ? (
          <Empty>No team actions match.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH}>Date and time</th><th className={TH}>Team member</th><th className={TH}>What they did</th><th className={TH}>Details</th></tr></thead>
              <tbody>
                {events.map((e) => <AuditRow key={e.id} e={e} name={recNames.get(nameKey(e)) ?? null} person={people.get(e.actor_id ?? "")} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Pager page={page} size={SIZE} shown={events.length} total={count} path="/cms/audit" params={params} />
    </>
  );
}
