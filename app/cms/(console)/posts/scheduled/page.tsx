import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { goesOut } from "@/lib/cms-schedule";
import { cmsDeletePost } from "@/app/cms/actions";
import { cmsPublishNow } from "@/app/cms/schedule-actions";
import { ConfirmSubmit } from "@/components/cms/client";
import { RescheduleForm, ScheduleForm } from "@/components/cms/schedule-kit";
import { BTN_DANGER, BTN_OUTLINE, Card, Empty, PageHeader, Person } from "@/components/cms/ui";

export const metadata = { title: "Scheduled posts" };
export const dynamic = "force-dynamic";

type Row = { id: string; body: string; visibility: string; scheduled_at: string; author: { id: string; full_name: string; avatar_url: string | null } | null };

/** CMS Phase 6e (Dec 10, SK): posts waiting to go out, and "Schedule a post". The database publishes them every minute. */
export default async function ScheduledPosts() {
  const { supabase, profile } = await requireCms("posts");
  const { data } = await supabase.from("posts")
    .select("id, body, visibility, scheduled_at, author:profiles!posts_author_id_fkey(id, full_name, avatar_url)")
    .eq("status", "scheduled").order("scheduled_at").limit(200);
  const rows = (data ?? []) as unknown as Row[];
  const nowIso = new Date().toISOString();
  return (
    <>
      <Link href="/cms/posts" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-3.5 w-3.5" /> All posts</Link>
      <PageHeader title="Scheduled posts" description="Posts waiting to go out. Each one publishes on its own at its time (Toronto time), checked every minute." />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ScheduleForm nowIso={nowIso} me={(profile as { full_name?: string }).full_name || "you"} />
        <Card flush title={`Waiting to go out (${rows.length})`}>
          {rows.length === 0 ? <Empty>Nothing is scheduled.</Empty> : (
            <ul className="divide-y divide-zinc-100">
              {rows.map((r) => (
                <li key={r.id} className="grid gap-2 px-4 py-3 text-[0.875rem]">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-zinc-950">{goesOut(r.scheduled_at)}</b>
                    <span className="text-[0.8125rem] text-zinc-500">· {r.visibility === "members" ? "Members only" : "Everyone"}</span>
                    <span className="flex-1" />
                    <Person person={r.author} size={22} />
                  </div>
                  <p className="line-clamp-3 whitespace-pre-wrap text-zinc-800">{r.body}</p>
                  <div className="flex flex-wrap gap-2">
                    <details className="group w-full">
                      <summary className={`${BTN_OUTLINE} h-8 w-fit cursor-pointer list-none px-2.5`}>Change time</summary>
                      <div className="mt-2"><RescheduleForm postId={r.id} nowIso={nowIso} at={r.scheduled_at} /></div>
                    </details>
                    <form action={cmsPublishNow.bind(null, r.id)}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`} confirm="Publish this post on the feed now?">Publish now</ConfirmSubmit></form>
                    <form action={cmsDeletePost.bind(null, r.id, "/cms/posts/scheduled")}><ConfirmSubmit className={`${BTN_DANGER} h-8 px-2.5`} confirm="Cancel this scheduled post? It’s deleted; you can undo for 10 seconds.">Cancel</ConfirmSubmit></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
