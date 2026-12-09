import Link from "next/link";
import { requireCms, pageOf, rangeOf, cleanSearch, fmtDate, isUuid, CMS_PAGE } from "@/lib/cms";
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, Empty, Filters, INPUT, PageHeader, Pager, Person, SELECT, TABLE, TD, TH, TR } from "@/components/cms/ui";
import { cmsBulkPosts, cmsDeletePost, cmsHidePost, cmsPinPost, cmsSetPostComments } from "@/app/cms/actions";
import { AllCheck, BulkBar, MenuAction, MenuLink, RowCheck, RowMenu } from "@/components/cms/list-kit";
import { plural, POST_KINDS, VISIBILITY } from "@/lib/cms-words";
import { unansweredQuestions } from "@/lib/cms-inbox";

export const metadata = { title: "Posts" };
const FORM = "post-bulk";

const KINDS = ["update", "question", "win", "offer", "hiring", "intro"];
type Params = { q?: string; kind?: string; author?: string; group?: string; pinned?: string; hidden?: string; unanswered?: string; page?: string };
type Row = {
  id: string;
  body: string;
  kind: string;
  visibility: string;
  image_url: string | null;
  created_at: string;
  pinned_at: string | null;
  hidden_at: string | null;
  comments_closed: boolean | null;
  author: { id: string; full_name: string; avatar_url: string | null } | null;
  group: { id: string; name: string } | null;
};
type Stats = { post_id: string; reactions: number; comments: number; reposts: number; saves: number; reports: number };

export default async function CmsPosts({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const { supabase } = await requireCms("posts");
  const params = {
    q: cleanSearch(sp.q),
    kind: KINDS.includes(sp.kind ?? "") ? sp.kind : "",
    author: isUuid(sp.author) ? sp.author : "",
    group: isUuid(sp.group) ? sp.group : "",
    pinned: sp.pinned === "yes" || sp.pinned === "no" ? sp.pinned : "",
    hidden: sp.hidden === "yes" || sp.hidden === "no" ? sp.hidden : "",
    unanswered: sp.unanswered === "yes" ? "yes" : "",
  };
  // Dec 9 (SK): from the dashboard's "Unanswered questions" card — questions over 48 hours old with no reply from anyone else
  const unanswered = params.unanswered ? (await unansweredQuestions(supabase)).ids : null;

  let query = supabase
    .from("posts")
    .select(
      "id, body, kind, visibility, image_url, created_at, pinned_at, hidden_at, comments_closed, author:profiles!posts_author_id_fkey(id, full_name, avatar_url), group:groups!posts_group_id_fkey(id, name)",
      { count: "exact" },
    )
    .neq("status", "scheduled") // CMS Phase 6e: scheduled posts have their own page
    .order("created_at", { ascending: false })
    .range(...rangeOf(page));
  if (params.q) query = query.ilike("body", `%${params.q}%`);
  if (params.kind) query = query.eq("kind", params.kind);
  if (params.author) query = query.eq("author_id", params.author);
  if (params.group) query = query.eq("group_id", params.group);
  if (params.pinned === "yes") query = query.not("pinned_at", "is", null);
  if (params.pinned === "no") query = query.is("pinned_at", null);
  if (params.hidden === "yes") query = query.not("hidden_at", "is", null);
  if (params.hidden === "no") query = query.is("hidden_at", null);
  if (unanswered) query = query.in("id", unanswered.length ? unanswered : ["00000000-0000-0000-0000-000000000000"]);
  const [{ data, count, error }, { count: waiting }] = await Promise.all([query, supabase.from("posts").select("id", { count: "exact", head: true }).eq("status", "scheduled")]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const { data: st } = rows.length ? await supabase.rpc("cms_post_stats", { p_ids: rows.map((r) => r.id) }) : { data: [] };
  const stats = new Map(((st ?? []) as Stats[]).map((s) => [s.post_id, s]));
  const hub = process.env.NEXT_PUBLIC_SITE_URL || "";

  return (
    <>
      <PageHeader
        title="Posts"
        description={`${plural(count ?? 0, "post")} on SMB Circle, including private and group posts.`}
        actions={<>
          <Link href="/cms/posts/scheduled" className={BTN_OUTLINE}>Scheduled ({waiting ?? 0})</Link>
          <Link href="/cms/posts/scheduled" className={BTN_PRIMARY}>Schedule a post</Link>
        </>}
      />
      <Filters reset="/cms/posts">
        <input name="q" defaultValue={params.q} placeholder="Words in the post" aria-label="Search posts" className={`${INPUT} min-w-[13.75rem] flex-1`} />
        <select name="kind" defaultValue={params.kind} aria-label="Type" className={SELECT}>
          <option value="">Any type</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>{POST_KINDS[k]}</option>
          ))}
        </select>
        <select name="pinned" defaultValue={params.pinned} aria-label="Pinned" className={SELECT}>
          <option value="">Pinned or not</option>
          <option value="yes">Pinned only</option>
          <option value="no">Not pinned</option>
        </select>
        {/* Dec 3 (SK): hidden posts (kept, not deleted) */}
        <select name="hidden" defaultValue={params.hidden} aria-label="Hidden" className={SELECT}>
          <option value="">Shown or hidden</option>
          <option value="no">Shown only</option>
          <option value="yes">Hidden only</option>
        </select>
        <select name="unanswered" defaultValue={params.unanswered} aria-label="Answered" className={SELECT}>
          <option value="">Answered or not</option>
          <option value="yes">Unanswered over 48 h</option>
        </select>
        {params.author && <input type="hidden" name="author" value={params.author} />}
        {params.group && <input type="hidden" name="group" value={params.group} />}
      </Filters>
      {(params.author || params.group) && (
        <p className="text-[0.8438rem] text-zinc-600">
          Showing posts {params.author ? "by one member" : "in one group"}. <Link href="/cms/posts" className="font-semibold text-blue-600 hover:underline">Show all posts</Link>
        </p>
      )}

      <BulkBar
        formId={FORM}
        action={cmsBulkPosts}
        hint="Tick posts to act on many at once"
        acts={[
          { act: "hide", label: "Hide", ask: (n) => `Hide ${n === 1 ? "this post" : `${n} posts`}? Members won’t see ${n === 1 ? "it" : "them"}; the authors still do.` },
          { act: "show", label: "Show" },
          { act: "comments_off", label: "Turn off comments" },
          { act: "comments_on", label: "Turn on comments" },
          { act: "delete", label: "Delete…", danger: true, ask: (n) => `Delete ${n === 1 ? "this post" : `${n} posts`}? You can undo this for 10 seconds; after 30 days ${n === 1 ? "it is" : "they are"} removed for good.` },
        ]}
      />
      <Card flush>
        {rows.length === 0 ? (
          <Empty>No posts match.</Empty>
        ) : (
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={`${TH} w-10`}><AllCheck formId={FORM} /></th>
                <th className={TH}>Post</th>
                <th className={TH}>Author</th>
                <th className={`${TH} text-right`}>Reactions</th>
                <th className={`${TH} text-right`}>Comments</th>
                <th className={`${TH} text-right`}>Reports</th>
                <th className={TH}>Posted</th>
                <th className={TH}>Status</th>
                <th className={`${TH} w-12`}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const s = stats.get(p.id);
                const facts = [POST_KINDS[p.kind] ?? p.kind, VISIBILITY[p.visibility] ?? p.visibility, p.group ? `in ${p.group.name}` : null, p.image_url ? "photo" : null, p.comments_closed ? "comments off" : null].filter(Boolean);
                const label = p.body ? p.body.slice(0, 40) : "post";
                return (
                  <tr key={p.id} className={`${TR} has-[:checked]:bg-[#EAF3FB]`}>
                    <td className={TD}><RowCheck formId={FORM} id={p.id} label={label} /></td>
                    <td className={`${TD} max-w-[26rem]`}>
                      <Link href={`/cms/posts/${p.id}`} className="block font-semibold text-zinc-900 hover:underline">
                        <span className="line-clamp-1">{p.body || "(Photo or poll, no text)"}</span>
                      </Link>
                      <span className="text-[0.8125rem] text-zinc-500">{facts.join(" · ")}</span>
                    </td>
                    <td className={`${TD} max-w-[11rem]`}><Person person={p.author} size={28} /></td>
                    <td className={`${TD} text-right tabular-nums`}>{s?.reactions ?? 0}</td>
                    <td className={`${TD} text-right tabular-nums`}>{s?.comments ?? 0}</td>
                    <td className={`${TD} text-right tabular-nums ${s?.reports ? "font-semibold text-rose-600" : ""}`}>{s?.reports ?? 0}</td>
                    <td className={`${TD} whitespace-nowrap text-zinc-600`}>{fmtDate(p.created_at)}</td>
                    <td className={TD}>{p.hidden_at ? <Badge tone="zinc">Hidden</Badge> : p.pinned_at ? <Badge tone="blue">Pinned</Badge> : <Badge tone="green">Shown</Badge>}</td>
                    <td className={`${TD} text-right`}>
                      <RowMenu label={label}>
                        <MenuLink href={`/cms/posts/${p.id}`}>Open</MenuLink>
                        <MenuLink href={`${hub}/posts/${p.id}`} external>View on hub ↗</MenuLink>
                        <MenuAction action={cmsPinPost.bind(null, p.id, !p.pinned_at)}>{p.pinned_at ? "Unpin" : "Pin to top"}</MenuAction>
                        <MenuAction action={cmsHidePost.bind(null, p.id, !p.hidden_at)} confirm={p.hidden_at ? undefined : "Hide this post? Members won’t see it anywhere on the hub. The author still sees it, and you can show it again any time."}>
                          {p.hidden_at ? "Show" : "Hide"}
                        </MenuAction>
                        <MenuAction action={cmsSetPostComments.bind(null, p.id, !!p.comments_closed)}>{p.comments_closed ? "Turn on comments" : "Turn off comments"}</MenuAction>
                        <MenuAction danger action={cmsDeletePost.bind(null, p.id, undefined)} confirm="Delete this post? You can undo this for 10 seconds; after 30 days it is removed for good.">
                          Delete…
                        </MenuAction>
                      </RowMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={count} path="/cms/posts" params={params as Record<string, string>} />
    </>
  );
}
