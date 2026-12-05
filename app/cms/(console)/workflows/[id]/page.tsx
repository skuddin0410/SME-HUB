import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCms, isUuid } from "@/lib/cms";
import { BTN_OUTLINE, PageHeader } from "@/components/cms/ui";
import { WorkflowEditor } from "@/components/cms/workflow-editor";
import { RunList, type RunRow } from "@/components/cms/workflow-bits";
import type { Workflow } from "@/lib/workflows";

export const metadata = { title: "Workflow" };

export default async function CmsWorkflow({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { supabase } = await requireCms();
  const [{ data: w }, { data: groups }, { data: events }, { data: courses }, { data: tags }, { data: inds }, { data: runs }, { data: discounts }, { data: levels }] = await Promise.all([
    supabase.from("workflows").select("*").eq("id", id).maybeSingle(),
    supabase.from("groups").select("id, name").order("name").limit(300),
    supabase.from("hub_events").select("id, title, starts_at, type").order("starts_at", { ascending: false, nullsFirst: false }).limit(200),
    supabase.from("courses").select("id, title, badge_name").order("title").limit(300),
    supabase.from("member_tags").select("tag").limit(2000),
    supabase.from("companies").select("category").not("category", "eq", "").limit(3000),
    supabase.from("wf_runs").select("id, status, step_index, started_at, updated_at, wake_at, note, run_key, member:profiles!wf_runs_member_id_fkey(id, full_name), company:companies!wf_runs_company_id_fkey(id, name), event:hub_events!wf_runs_event_id_fkey(id, title), wf_step_log(id, step_index, label, status, reason, at)")
      .eq("workflow_id", id).order("started_at", { ascending: false }).limit(25),
    supabase.from("recognition_discounts").select("key, label").eq("active", true).order("label"),
    supabase.from("recognition_levels").select("level, name").order("level"),
  ]);
  if (!w) notFound();
  const wf = w as Workflow;
  return (
    <>
      <PageHeader title={wf.name} description={wf.description || "A workflow"} actions={<Link href="/cms/workflows" className={BTN_OUTLINE}>All workflows</Link>} />
      <WorkflowEditor
        wf={wf}
        groups={((groups ?? []) as { id: string; name: string }[])}
        events={((events ?? []) as { id: string; title: string; starts_at: string | null; type: string }[])}
        courses={((courses ?? []) as { id: string; title: string; badge_name: string }[])}
        tags={[...new Set(((tags ?? []) as { tag: string }[]).map((t) => t.tag))].sort()}
        industries={[...new Set(((inds ?? []) as { category: string }[]).map((c) => c.category))].sort()}
        rec={{ events: ((events ?? []) as { id: string; title: string }[]), discounts: ((discounts ?? []) as { key: string; label: string }[]), levels: ((levels ?? []) as { level: number; name: string }[]) }}
      />
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-jakarta text-[1.0625rem] font-bold text-zinc-900">Recent runs</h2>
          <Link href={`/cms/workflows/history?workflow=${wf.id}`} className="text-[0.8438rem] font-semibold text-blue-700 hover:underline">Full history</Link>
        </div>
        <RunList runs={(runs ?? []) as unknown as RunRow[]} />
      </section>
    </>
  );
}
