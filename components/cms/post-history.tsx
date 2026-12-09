import { requireCms, fmtDate } from "@/lib/cms";
import { wordDiff, type DiffPart } from "@/lib/cms-cleanup";
import { cmsRestorePostVersion } from "@/app/cms/cleanup-actions";
import { ConfirmSubmit } from "@/components/cms/client";
import { BTN_OUTLINE, Card } from "@/components/cms/ui";

type Edit = { id: string; edited_at: string; old_title: string | null; old_body: string | null; editor: { full_name: string } | null };
const text = (title: string | null | undefined, body: string | null | undefined) => [title?.trim(), body?.trim()].filter(Boolean).join("\n\n");

function Diff({ parts }: { parts: DiffPart[] }) {
  return (
    <p className="mt-2 whitespace-pre-wrap break-words text-[0.875rem] leading-relaxed text-zinc-800">
      {parts.map((p, i) => p.t === "same" ? <span key={i}>{p.s}</span>
        : p.t === "del" ? <del key={i} className="bg-rose-100 text-rose-800">{p.s}</del>
        : <ins key={i} className="bg-emerald-100 text-emerald-800 no-underline">{p.s}</ins>)}
    </p>
  );
}

/**
 * CMS Phase 6d (Dec 9, SK): every earlier version of a post (newest first), with what each edit changed, and Restore.
 * The database keeps the version before each edit in post_edits.
 */
export async function PostHistory({ postId, now }: { postId: string; now: { title: string | null; body: string | null } }) {
  const { supabase } = await requireCms("posts");
  const { data } = await supabase.from("post_edits").select("id, edited_at, old_title, old_body, editor:profiles!post_edits_editor_id_fkey(full_name)").eq("post_id", postId).order("edited_at", { ascending: false }).limit(50);
  const edits = (data ?? []) as unknown as Edit[];
  if (!edits.length) return <Card title="Edit history"><p className="text-[0.875rem] text-zinc-500">This post hasn’t been edited.</p></Card>;
  // the edit saved at edits[i] changed edits[i]'s old text into the next newer text
  const newer = (i: number) => (i === 0 ? text(now.title, now.body) : text(edits[i - 1].old_title, edits[i - 1].old_body));
  return (
    <Card title={`Edit history (${edits.length})`}>
      <div className="grid gap-2">
        {edits.map((e, i) => (
          <div key={e.id} className="rounded-xl border border-zinc-200 bg-white px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
              <b className="text-zinc-900">{fmtDate(e.edited_at, true)}</b>
              <span className="text-zinc-500">· edited by {e.editor?.full_name ?? "a deleted member"}</span>
              <span className="flex-1" />
              <form action={cmsRestorePostVersion.bind(null, e.id)}>
                <ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`} confirm="Put the post back as it was before this edit? The current version is kept in the history.">Restore this version</ConfirmSubmit>
              </form>
            </div>
            <Diff parts={wordDiff(text(e.old_title, e.old_body), newer(i))} />
          </div>
        ))}
        <p className="text-[0.8125rem] text-zinc-500">Each entry shows what that edit changed: removed words in red, added words in green.</p>
      </div>
    </Card>
  );
}
