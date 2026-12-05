import Link from "next/link";
import { requireCms, isUuid } from "@/lib/cms";
import { BTN_OUTLINE, INPUT, PageHeader, SELECT } from "@/components/cms/ui";
import { RunList, type RunRow } from "@/components/cms/workflow-bits";

export const metadata = { title: "Workflow history" };

const RUN_SELECT = "id, status, step_index, started_at, updated_at, wake_at, note, run_key, workflow:workflows!wf_runs_workflow_id_fkey(id, name), member:profiles!wf_runs_member_id_fkey(id, full_name), company:companies!wf_runs_company_id_fkey(id, name), event:hub_events!wf_runs_event_id_fkey(id, title), wf_step_log(id, step_index, label, status, reason, at)";

/** Every run, by member, business or event: each step with its time and reason in plain words. */
export default async function WorkflowHistory({ searchParams }: { searchParams: Promise<{ q?: string; workflow?: string; event?: string; status?: string; company?: string; member?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireCms();
  let q = supabase.from("wf_runs").select(RUN_SELECT).order("started_at", { ascending: false }).limit(100);
  if (isUuid(sp.workflow)) q = q.eq("workflow_id", sp.workflow);
  if (isUuid(sp.event)) q = q.eq("event_id", sp.event);
  if (isUuid(sp.company)) q = q.eq("company_id", sp.company);
  if (isUuid(sp.member)) q = q.eq("member_id", sp.member);
  if (sp.status && ["waiting", "done", "stopped", "failed", "cancelled"].includes(sp.status)) q = q.eq("status", sp.status);
  // a name: members or businesses whose name matches
  const term = (sp.q ?? "").trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (term.length > 1) {
    const [{ data: ppl }, { data: cos }] = await Promise.all([
      supabase.from("profiles").select("id").ilike("full_name", `%${term}%`).limit(50),
      supabase.from("companies").select("id").ilike("name", `%${term}%`).limit(50),
    ]);
    const m = (ppl ?? []).map((x) => x.id as string), c = (cos ?? []).map((x) => x.id as string);
    q = q.or([m.length ? `member_id.in.(${m.join(",")})` : "", c.length ? `company_id.in.(${c.join(",")})` : ""].filter(Boolean).join(",") || "member_id.is.null,member_id.not.is.null");
    if (!m.length && !c.length) q = q.eq("id", "00000000-0000-0000-0000-000000000000");
  }
  const [{ data, error }, { data: wfs }, { data: evs }, { data: recent }] = await Promise.all([
    q,
    supabase.from("workflows").select("id, name").order("name"),
    supabase.from("hub_events").select("id, title").order("starts_at", { ascending: false, nullsFirst: false }).limit(100),
    supabase.from("wf_events").select("id, kind, ref, at, outcome, member:profiles!wf_events_member_id_fkey(full_name), company:companies!wf_events_company_id_fkey(name)").order("id", { ascending: false }).limit(15),
  ]);
  if (error) throw new Error(error.message);
  return (
    <>
      <PageHeader title="Workflow history" description="What each workflow did for each person, business or event, step by step." actions={<Link href="/cms/workflows" className={BTN_OUTLINE}>All workflows</Link>} />
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Member or business name" className={INPUT} aria-label="Member or business name" />
        <select name="workflow" defaultValue={sp.workflow ?? ""} className={SELECT} aria-label="Workflow"><option value="">All workflows</option>{((wfs ?? []) as { id: string; name: string }[]).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        <select name="event" defaultValue={sp.event ?? ""} className={SELECT} aria-label="Event"><option value="">Any event</option>{((evs ?? []) as { id: string; title: string }[]).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select>
        <select name="status" defaultValue={sp.status ?? ""} className={SELECT} aria-label="Status"><option value="">Any status</option><option value="waiting">Waiting</option><option value="done">Done</option><option value="stopped">Stopped</option><option value="failed">Failed</option></select>
        <button className={BTN_OUTLINE}>Show</button>
      </form>
      <RunList runs={(data ?? []) as unknown as RunRow[]} />
      <section className="flex flex-col gap-2">
        <h2 className="font-jakarta text-[1.0625rem] font-bold text-zinc-900">Latest events received</h2>
        <p className="text-[0.8125rem] text-zinc-500">Everything that could start a workflow, including replays that were recognised and not run again.</p>
        <ul className="rounded-xl border border-zinc-200 bg-white text-[0.8438rem]">
          {((recent ?? []) as unknown as { id: number; kind: string; at: string; outcome: string; member: { full_name: string } | null; company: { name: string } | null }[]).map((e) => (
            <li key={e.id} className="flex flex-wrap gap-x-3 border-b border-zinc-100 px-4 py-2 last:border-0">
              <span className="text-zinc-500">{new Date(e.at).toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              <span className="font-medium text-zinc-900">{e.kind.replace(/_/g, " ")}</span>
              <span className="text-zinc-700">{e.member?.full_name ?? ""}{e.company ? ` · ${e.company.name}` : ""}</span>
              <span className="text-zinc-500">{e.outcome}</span>
            </li>))}
        </ul>
      </section>
    </>
  );
}
