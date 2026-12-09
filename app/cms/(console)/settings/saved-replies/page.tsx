import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCms, isUuid } from "@/lib/cms";
import { CTOPICS, topicLabel } from "@/lib/contact";
import { plural } from "@/lib/cms-words";
import { cmsDeleteReply } from "@/app/cms/inbox-actions";
import { SavedReplyForm } from "@/components/cms/saved-reply-form";
import { ConfirmSubmit } from "@/components/cms/client";
import { BTN_DANGER, BTN_PRIMARY, Card, PageHeader } from "@/components/cms/ui";

export const metadata = { title: "Saved replies" };

type Reply = { id: string; title: string; topic: string; body: string; uses: number };

/** CMS Phase 6b (Dec 9, SK): saved replies, written once and used by the whole team on contact messages. */
export default async function CmsSavedReplies({ searchParams }: { searchParams: Promise<{ id?: string; new?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireCms("inbox");
  const { data } = await supabase.from("saved_replies").select("id, title, topic, body, uses").order("uses", { ascending: false }).order("title");
  const list = (data ?? []) as Reply[];
  const making = sp.new === "1";
  const current = making ? null : list.find((r) => r.id === sp.id) ?? (isUuid(sp.id) ? null : list[0]) ?? null;
  const topics = CTOPICS.map(([k, l]) => [k, l] as [string, string]);

  return (
    <>
      <PageHeader title="Saved replies" description="Replies the whole team can use on contact messages. The most used are listed first."
        actions={<Link href="/cms/settings/saved-replies?new=1" className={BTN_PRIMARY}><Plus className="h-4 w-4" /> New saved reply</Link>} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <ul className="grid gap-2">
          {list.length === 0 && <li className="rounded-xl border border-dashed border-zinc-300 p-4 text-[0.875rem] text-zinc-500">No saved replies yet.</li>}
          {list.map((r) => (
            <li key={r.id}>
              <Link href={`/cms/settings/saved-replies?id=${r.id}`} aria-current={current?.id === r.id ? "true" : undefined}
                className={`block rounded-xl border bg-white px-4 py-3 hover:border-zinc-400 ${current?.id === r.id ? "border-sky-600 ring-1 ring-sky-600" : "border-zinc-200"}`}>
                <b className="block text-[0.9063rem] font-semibold text-zinc-900">{r.title}</b>
                <span className="text-[0.8125rem] text-zinc-500">{r.topic ? topicLabel(r.topic) : "Any topic"} · used {plural(r.uses, "time")}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="grid gap-3">
          {making || current ? (
            <Card title={making ? "New saved reply" : current!.title}>
              <SavedReplyForm key={making ? "new" : current!.id} id={making ? null : current!.id} start={making ? { title: "", topic: "", body: "Hi {first name},\n\n\n\n{my first name}, SMB Circle team" } : current!} topics={topics} />
            </Card>
          ) : null}
          {current && !making && (
            <form action={cmsDeleteReply.bind(null, current.id)} className="justify-self-start">
              <ConfirmSubmit className={BTN_DANGER} confirm={`Delete the saved reply “${current.title}” for everyone on the team?`}>Delete this saved reply</ConfirmSubmit>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
