import Link from "next/link";
import { requireCms, pageOf, rangeOf, cleanSearch, fmtDate, CMS_PAGE } from "@/lib/cms";
import { Badge, Card, Empty, Filters, INPUT, SELECT, PageHeader, Pager, Person, TABLE, TD, TH, TR } from "@/components/cms/ui";
import { cmsBulkComments, cmsDeleteComment, cmsHideComment } from "@/app/cms/actions";
import { AllCheck, BulkBar, MenuAction, MenuLink, RowCheck, RowMenu } from "@/components/cms/list-kit";
import { plural } from "@/lib/cms-words";

export const metadata = { title: "Comments" };
const FORM = "comment-bulk";
type Who = { id: string; full_name: string; avatar_url: string | null };
type Row = { id: string; body: string; created_at: string; post_id: string; hidden_at: string | null; author: Who | null; post: { id: string; body: string } | null };

export default async function CmsComments({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const q = cleanSearch(sp.q);
  const show = sp.show === "shown" || sp.show === "hidden" ? sp.show : "";
  const { supabase } = await requireCms("posts");
  let query = supabase
    .from("comments")
    .select("id, body, created_at, post_id, hidden_at, author:profiles!comments_author_id_fkey(id, full_name, avatar_url), post:posts!comments_post_id_fkey(id, body)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(...rangeOf(page));
  if (q) query = query.ilike("body", `%${q}%`);
  if (show === "shown") query = query.is("hidden_at", null);
  if (show === "hidden") query = query.not("hidden_at", "is", null);
  // CMS review R2: comments the automatic checks stopped never reach this table; they wait in Held for review
  const [{ data, count, error }, { count: held }] = await Promise.all([
    query,
    supabase.from("held_items").select("id", { count: "exact", head: true }).eq("kind", "comment").is("decision", null),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageHeader title="Comments" description={`${plural(count ?? 0, "comment")} on posts, newest first.`} />
      <Filters reset="/cms/comments">
        <input name="q" defaultValue={q} placeholder="Words in the comment" aria-label="Search comments" className={`${INPUT} min-w-[15rem] flex-1`} />
        <select name="show" defaultValue={show} aria-label="Shown or hidden" className={SELECT}>
          <option value="">Shown and hidden</option>
          <option value="shown">Shown only</option>
          <option value="hidden">Hidden only</option>
        </select>
      </Filters>
      <p className="mb-3 text-[0.8125rem] text-zinc-600">
        {held ? (
          <Link href="/cms/settings/moderation?tab=held" className="font-semibold text-zinc-900 underline">{plural(held, "comment")} held for review</Link>
        ) : (
          "No comments held for review."
        )}{" "}
        The automatic checks hold a comment before anyone sees it.
      </p>
      <BulkBar
        formId={FORM}
        action={cmsBulkComments}
        hint="Tick comments to act on many at once"
        acts={[
          { act: "hide", label: "Hide", ask: (n) => `Hide ${n === 1 ? "this comment" : `${n} comments`}? Members won’t see ${n === 1 ? "it" : "them"}; the authors still do.` },
          { act: "show", label: "Show" },
          { act: "delete", label: "Delete…", danger: true, ask: (n) => `Delete ${n === 1 ? "this comment" : `${n} comments`}? You can undo this for 10 seconds.` },
        ]}
      />
      <Card flush>
        {rows.length === 0 ? (
          <Empty>No comments match.</Empty>
        ) : (
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={`${TH} w-10`}><AllCheck formId={FORM} /></th>
                <th className={TH}>Comment</th>
                <th className={TH}>Author</th>
                <th className={TH}>Posted</th>
                <th className={TH}>Status</th>
                <th className={`${TH} w-12`}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className={`${TR} has-[:checked]:bg-[#EAF3FB] ${c.hidden_at ? "text-zinc-400" : ""}`}>
                  <td className={TD}><RowCheck formId={FORM} id={c.id} label={c.body.slice(0, 40)} /></td>
                  <td className={`${TD} max-w-[30rem]`}>
                    <span className={`line-clamp-1 font-semibold ${c.hidden_at ? "text-zinc-500" : "text-zinc-900"}`}>{c.body}</span>
                    <Link href={`/cms/posts/${c.post_id}`} className="line-clamp-1 text-[0.8125rem] text-zinc-500 hover:underline">On: {c.post?.body || "a post"}</Link>
                  </td>
                  <td className={`${TD} max-w-[12rem]`}><Person person={c.author} size={28} /></td>
                  <td className={`${TD} whitespace-nowrap text-zinc-600`}>{fmtDate(c.created_at, true)}</td>
                  <td className={TD}>{c.hidden_at ? <Badge tone="zinc">Hidden</Badge> : <Badge tone="green">Shown</Badge>}</td>
                  <td className={`${TD} text-right`}>
                    <RowMenu label={c.body.slice(0, 40)}>
                      <MenuLink href={`/cms/posts/${c.post_id}`}>Open the post</MenuLink>
                      <MenuAction action={cmsHideComment.bind(null, c.id, !c.hidden_at)} confirm={c.hidden_at ? undefined : "Hide this comment? Members won’t see it; the author still does. You can show it again any time."}>
                        {c.hidden_at ? "Show" : "Hide"}
                      </MenuAction>
                      <MenuAction danger action={cmsDeleteComment.bind(null, c.id)} confirm="Delete this comment? You can undo this for 10 seconds.">Delete…</MenuAction>
                    </RowMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={count} path="/cms/comments" params={{ q, show }} />
    </>
  );
}
