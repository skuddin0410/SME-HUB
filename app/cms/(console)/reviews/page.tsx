import { Star } from "lucide-react";
import { requireCms, pageOf, rangeOf, fmtDate, CMS_PAGE } from "@/lib/cms";
import { Badge, Card, Empty, Filters, PageHeader, Pager, Person, SELECT, TABLE, TD, TH, TR } from "@/components/cms/ui";
import { cmsDeleteReview } from "@/app/cms/actions";
import { cmsSetReviewStatus } from "@/app/cms/launch-actions";
import { MenuAction, MenuLink, RowMenu } from "@/components/cms/list-kit";
import { plural } from "@/lib/cms-words";

export const metadata = { title: "Reviews" };
type Row = { company_id: string; author_id: string; rating: number; body: string; created_at: string; status: string; author: { id: string; full_name: string; avatar_url: string | null; is_sample: boolean } | null; company: { name: string } | null };
const SHOW = [["", "All reviews"], ["published", "Shown"], ["hidden", "Hidden"], ["pending", "Waiting for approval"], ["reported", "Reported"], ["demo", "Written by demo accounts"]] as const;

export default async function CmsReviews({ searchParams }: { searchParams: Promise<{ rating?: string; show?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const rating = ["1", "2", "3", "4", "5"].includes(sp.rating ?? "") ? sp.rating! : "";
  const show = SHOW.some(([k]) => k === sp.show) ? sp.show! : "";
  const { supabase } = await requireCms("posts");
  // CMS review R1: reported reviews (open reports) and reviews by demo accounts
  const reported = show === "reported"
    ? ((await supabase.from("business_reports").select("company_id, review_author_id").eq("status", "open").not("review_author_id", "is", null)).data ?? []) as { company_id: string; review_author_id: string }[]
    : null;
  let query = supabase
    .from("company_reviews")
    .select(`company_id, author_id, rating, body, created_at, status, author:profiles!company_reviews_author_id_fkey${show === "demo" ? "!inner" : ""}(id, full_name, avatar_url, is_sample), company:companies!company_reviews_company_id_fkey(name)`, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(...rangeOf(page));
  if (rating) query = query.eq("rating", Number(rating));
  if (show === "published" || show === "hidden" || show === "pending") query = query.eq("status", show);
  if (show === "demo") query = query.eq("author.is_sample", true);
  if (reported) query = reported.length ? query.or(reported.map((r) => `and(company_id.eq.${r.company_id},author_id.eq.${r.review_author_id})`).join(",")) : query.eq("company_id", "00000000-0000-0000-0000-000000000000");
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageHeader title="Reviews" description="Star ratings members leave on business listings. Hidden reviews, and demo reviews while demo content is hidden, don’t count toward a business’s rating." />
      <Filters reset="/cms/reviews">
        <select name="rating" defaultValue={rating} aria-label="Rating" className={SELECT}>
          <option value="">Any rating</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{plural(n, "star")}</option>)}
        </select>
        <select name="show" defaultValue={show} aria-label="Which reviews" className={SELECT}>
          {SHOW.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Filters>
      <Card flush>
        {rows.length === 0 ? (
          <Empty>No reviews match.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH}>Business</th><th className={TH}>Rating</th><th className={TH}>Review</th><th className={TH}>By</th><th className={TH}>When</th><th className={`${TH} w-12`}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.company_id}:${r.author_id}`} className={TR}>
                    <td className={`${TD} font-semibold text-zinc-900`}>{r.company?.name ?? "Deleted listing"}</td>
                    <td className={TD}>
                      <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${r.rating} out of 5`}>
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {r.rating}
                      </span>
                    </td>
                    <td className={`${TD} min-w-[16rem] max-w-[28rem]`}>
                      <span className="line-clamp-2 text-zinc-800">{r.body || "No text"}</span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {r.author?.is_sample && <Badge tone="amber">Demo</Badge>}
                        {r.status === "hidden" && <Badge>Hidden</Badge>}
                        {r.status === "pending" && <Badge tone="amber">Waiting for approval</Badge>}
                      </span>
                    </td>
                    <td className={`${TD} max-w-[12.5rem]`}><Person person={r.author} size={26} /></td>
                    <td className={`${TD} whitespace-nowrap text-zinc-600`}>{fmtDate(r.created_at)}</td>
                    <td className={`${TD} text-right`}>
                      <RowMenu label={`review of ${r.company?.name ?? "a business"}`}>
                        {r.company && <MenuLink href={`/cms/businesses/${r.company_id}`}>Open the business</MenuLink>}
                        {r.status === "hidden"
                          ? <MenuAction action={cmsSetReviewStatus.bind(null, r.company_id, r.author_id, "published")}>Show again</MenuAction>
                          : <MenuAction action={cmsSetReviewStatus.bind(null, r.company_id, r.author_id, "hidden")} confirm="Hide this review? Members won’t see it and it stops counting toward the rating.">Hide</MenuAction>}
                        <MenuAction danger action={cmsDeleteReview.bind(null, r.company_id, r.author_id)} confirm="Delete this review? You can undo this for 10 seconds.">Delete…</MenuAction>
                      </RowMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={count} path="/cms/reviews" params={{ rating, show }} />
    </>
  );
}
