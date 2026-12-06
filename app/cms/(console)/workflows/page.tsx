import Link from "next/link";
import { requireCms, fmtDate, timeAgo } from "@/lib/cms";
import { BTN_OUTLINE, Card, Empty, PageHeader, TABLE, TD, TH, TR, Badge } from "@/components/cms/ui";
import { STATUS_LABEL, TRIGGERS, schedText, type Workflow } from "@/lib/workflows";
import { NewWorkflowButton } from "@/components/cms/workflow-bits";

export const metadata = { title: "Workflows" };

const TONE = { draft: "zinc", active: "green", paused: "amber", archived: "zinc" } as const;

/** Admin → Workflows: every workflow, its state, how it starts and what it did lately. */
export default async function CmsWorkflows({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const { supabase } = await requireCms();
  const [{ data, error }, { data: runs }, { data: settings }] = await Promise.all([
    supabase.from("workflows").select("id, name, description, status, mode, trigger, schedule, next_run_at, template_key, legacy, updated_at").order("status").order("name"),
    supabase.from("wf_runs").select("workflow_id, status, started_at").order("started_at", { ascending: false }).limit(2000),
    supabase.from("wf_settings").select("sender_id, email_on").eq("id", 1).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const all = (data ?? []) as Workflow[];
  const list = all.filter((w) => (show === "archived" ? w.status === "archived" : w.status !== "archived"));
  const stats = new Map<string, { n: number; failed: number; last: string | null }>();
  for (const r of (runs ?? []) as { workflow_id: string; status: string; started_at: string }[]) {
    const s = stats.get(r.workflow_id) ?? { n: 0, failed: 0, last: null };
    s.n++; if (r.status === "failed") s.failed++; if (!s.last) s.last = r.started_at;
    stats.set(r.workflow_id, s);
  }
  const how = (w: Workflow) => w.mode === "event" ? (TRIGGERS.find(([k]) => k === w.trigger)?.[1] ?? "Not set") : w.mode === "schedule" ? schedText(w.schedule) : "Run now, for an audience";
  const cfg = settings as { sender_id: string | null; email_on: boolean } | null;

  return (
    <>
      <PageHeader
        title="Workflows"
        description="Routine community work that runs on its own: welcomes, reminders, access and follow-ups. Start from a template (they’re drafts until you turn them on) or build one."
        actions={<>
          <Link href="/cms/workflows/history" className={BTN_OUTLINE}>Run history</Link>
          <Link href="/cms/workflows/settings" className={BTN_OUTLINE}>Settings</Link>
          <NewWorkflowButton />
        </>}
      />
      {!cfg?.sender_id && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[0.875rem] text-amber-900">
          Prepared messages need a sender account (the team account they come from). <Link className="font-semibold underline" href="/cms/workflows/settings">Choose it in Settings</Link>.
          {!cfg?.email_on && " Email steps are skipped until email sending is switched on there too."}
        </p>
      )}
      <div className="flex gap-2 text-[0.8438rem]">
        <Link href="/cms/workflows" className={show === "archived" ? "text-zinc-500 hover:text-zinc-900" : "font-semibold text-zinc-900"}>Current ({all.filter((w) => w.status !== "archived").length})</Link>
        <span className="text-zinc-300">·</span>
        <Link href="/cms/workflows?show=archived" className={show === "archived" ? "font-semibold text-zinc-900" : "text-zinc-500 hover:text-zinc-900"}>Archived ({all.filter((w) => w.status === "archived").length})</Link>
      </div>
      <Card flush>
        {list.length === 0 ? <Empty>No workflows here.</Empty> : (
          <table className={TABLE}>
            <thead><tr><th className={TH}>Workflow</th><th className={TH}>Status</th><th className={TH}>Runs when</th><th className={TH}>Runs</th><th className={TH}>Last run</th></tr></thead>
            <tbody>
              {list.map((w) => { const s = stats.get(w.id); return (
                <tr key={w.id} className={TR}>
                  <td className={`${TD} max-w-[28rem]`}>
                    <Link href={`/cms/workflows/${w.id}`} className="font-semibold text-zinc-900 hover:underline">{w.name}</Link>
                    {w.template_key && <span className="ml-2 text-[0.75rem] text-zinc-400">Template</span>}
                    {!!w.legacy && <span className="ml-2 text-[0.75rem] text-zinc-400">From the old Automations screen</span>}
                    <p className="line-clamp-1 text-[0.8125rem] text-zinc-500">{w.description}</p>
                  </td>
                  <td className={TD}><Badge tone={TONE[w.status]}>{STATUS_LABEL[w.status]}</Badge></td>
                  <td className={`${TD} text-zinc-700`}>{how(w)}{w.status === "active" && w.next_run_at && <span className="block text-[0.75rem] text-zinc-500">Next: {fmtDate(w.next_run_at)}</span>}</td>
                  <td className={`${TD} whitespace-nowrap text-zinc-700`}>{s?.n ?? 0}{s?.failed ? <span className="ml-1 text-rose-700">({s.failed} failed)</span> : null}</td>
                  <td className={`${TD} whitespace-nowrap text-zinc-600`}>{s?.last ? timeAgo(s.last) : "—"}</td>
                </tr>); })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
