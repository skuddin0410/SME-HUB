import Link from "next/link";
import { CheckCircle2, ExternalLink, FileSpreadsheet, Pencil, Plus, Trash2 } from "lucide-react";
import { requireCms, pageOf, rangeOf, cleanSearch, fmtDate, CMS_PAGE } from "@/lib/cms";
import { ConfirmSubmit } from "@/components/cms/client";
import { BTN_OUTLINE, BTN_PRIMARY, Badge, Card, Empty, Filters, INPUT, PageHeader, Pager, Person, SELECT } from "@/components/cms/ui";
import { BIZ_STATUSES, bizStatus, statusFilter } from "@/lib/cms-business-status";
import { cmsBulkCompanyStatus, cmsDeleteCompany, cmsPublishAllDrafts, cmsPublishCompany } from "@/app/cms/actions";
import { BulkBar } from "@/components/cms/bulk-bar";
import { isImportAdmin } from "@/lib/import/guard";

export const metadata = { title: "Business listings" };

/** Row actions: one labelled Edit button, then small icon buttons (View, Publish, Delete) that show their name on hover. */
const ACT_EDIT = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 text-[0.8125rem] font-semibold text-zinc-800 hover:bg-zinc-100";
const ACT_ICON = "inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 [&>svg.animate-spin+svg]:hidden";
type Row = {
  id: string;
  slug: string;
  name: string;
  category: string;
  sub: string | null;
  city: string;
  province: string;
  logo_url: string | null;
  status: string;
  created_at: string;
  owner: { id: string; full_name: string; avatar_url: string | null } | null;
  company_reviews: { rating: number }[];
};

export default async function CmsBusinesses({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; status?: string }> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const q = cleanSearch(sp.q);
  const status = statusFilter(sp.status);
  const { supabase } = await requireCms();
  let query = supabase
    .from("companies")
    .select("id, slug, name, category, sub, city, province, logo_url, status, created_at, owner:profiles!companies_owner_id_fkey(id, full_name, avatar_url), company_reviews(rating)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(...rangeOf(page));
  if (status) query = query.eq("status", status);
  if (q) query = query.or(`name.ilike.%${q}%,category.ilike.%${q}%,description.ilike.%${q}%`);
  const [{ data, count, error }, canImport] = await Promise.all([query, isImportAdmin(supabase)]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const hub = process.env.NEXT_PUBLIC_SITE_URL || "";

  return (
    <>
      <PageHeader
        title="Business listings"
        description="Every business page on SMB Circle. Edit opens the full page editor: everything the owner can change, plus status, owner and delete."
        actions={canImport ? (
          <span className="flex flex-wrap gap-2">
            <Link href="/cms/businesses/new" className={BTN_OUTLINE}><Plus className="h-4 w-4" /> Add a business</Link>
            <Link href="/cms/businesses/import" className={BTN_PRIMARY}><FileSpreadsheet className="h-4 w-4" /> Import from Excel</Link>
          </span>
        ) : undefined}
      />
      <Filters reset="/cms/businesses">
        <input name="q" defaultValue={q} placeholder="Business name, category or description" aria-label="Search businesses" className={`${INPUT} min-w-[15rem] flex-1`} />
        <select name="status" defaultValue={status} aria-label="Status" className={SELECT}>
          <option value="">All pages</option>
          {BIZ_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.value === "draft" ? "Drafts" : s.label}</option>)}
        </select>
      </Filters>
      {/* bulk status changes: the rows' checkboxes belong to this form (form="bulk-biz") */}
      {rows.length > 0 && (
        <form id="bulk-biz" action={cmsBulkCompanyStatus}>
          <BulkBar formId="bulk-biz" />
        </form>
      )}
      {status === "draft" && (count ?? 0) > 0 && (
        <form action={cmsPublishAllDrafts.bind(null, q)} className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
          <span className="text-[0.875rem] text-zinc-700">
            {count} {count === 1 ? "draft matches" : "drafts match"}{q ? ` “${q}”` : ""}, on every page of results.
          </span>
          <ConfirmSubmit className={`${BTN_PRIMARY} ml-auto`} confirm={`Publish all ${count} ${count === 1 ? "draft" : "drafts"}${q ? ` matching “${q}”` : ""}? They will show in the business directory for everyone.`}>
            Publish all {count} {count === 1 ? "draft" : "drafts"}
          </ConfirmSubmit>
        </form>
      )}
      {rows.length === 0 ? (
        <Card><Empty>No business listings match.</Empty></Card>
      ) : (
        <Card flush>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[60rem] text-[0.875rem]">
              <thead className="border-b border-zinc-200 bg-zinc-50/70">
                <tr>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500 w-10"><span className="sr-only">Select</span></th>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500">Business</th>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500">Category</th>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500">City</th>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500">Owner</th>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500">Status</th>
                  <th className="px-3 py-2.5 text-left text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500">Listed</th>
                  <th className="sticky right-0 z-[1] bg-zinc-50 px-3 py-2.5 text-right text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500 shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((c) => {
                  const ratings = c.company_reviews.map((r) => r.rating);
                  const st = bizStatus(c.status);
                  const avg = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null;
                  return (
                    <tr key={c.id} className="group hover:bg-zinc-50">
                      <td className="px-3 py-3 align-middle"><input type="checkbox" name="ids" value={c.id} form="bulk-biz" aria-label={`Select ${c.name}`} className="h-4 w-4" /></td>
                      <td className="px-3 py-3 align-middle">
                        <Link href={`/cms/businesses/${c.id}`} className="flex min-w-0 items-center gap-3">
                          {c.logo_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.logo_url} alt="" className="h-9 w-9 shrink-0 rounded-lg border border-zinc-200 object-cover" />
                          ) : (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 font-bold text-zinc-500">{c.name.slice(0, 1)}</span>
                          )}
                          <span className="min-w-0">
                            <span className="block max-w-[16rem] truncate font-semibold text-zinc-950 hover:underline">{c.name}</span>
                            <span className="block max-w-[16rem] truncate text-[0.75rem] text-zinc-500">/businesses/{c.slug}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 align-middle text-zinc-700">{c.category || "—"}{c.sub ? <span className="block text-[0.75rem] text-zinc-500">{c.sub}</span> : null}</td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-zinc-700">{[c.city, c.province].filter(Boolean).join(", ") || "—"}</td>
                      <td className="px-3 py-3 align-middle"><Person person={c.owner} size={24} /></td>
                      <td className="px-3 py-3 align-middle"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-zinc-600">{fmtDate(c.created_at)}{avg ? <span className="block text-[0.75rem] text-zinc-500">{avg}★ ({ratings.length} {ratings.length === 1 ? "review" : "reviews"})</span> : null}</td>
                      <td className="sticky right-0 z-[1] bg-white px-3 py-3 align-middle shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.12)] group-hover:bg-zinc-50">
                        <span className="flex items-center justify-end gap-1">
                          <Link href={`/cms/businesses/${c.id}`} className={ACT_EDIT}><Pencil className="h-3.5 w-3.5" /> Edit</Link>
                          <a href={`${hub}/businesses/${c.slug}`} target="_blank" rel="noreferrer" className={ACT_ICON} aria-label={`View ${c.name} on SMB Circle`} title="View on SMB Circle"><ExternalLink className="h-4 w-4" /></a>
                          {st.canPublish ? (
                            <form action={cmsPublishCompany.bind(null, c.id)}>
                              <ConfirmSubmit className={`${ACT_ICON} text-emerald-700 hover:bg-emerald-50`} label={`Publish ${c.name}`} confirm={`Publish ${c.name}? It will show in the business directory for everyone.`}><CheckCircle2 className="h-4 w-4" /></ConfirmSubmit>
                            </form>
                          ) : (
                            <span className="h-8 w-8" aria-hidden="true" />
                          )}
                          <form action={cmsDeleteCompany.bind(null, c.id)}>
                            <ConfirmSubmit className={`${ACT_ICON} text-rose-600 hover:bg-rose-50`} label={`Delete ${c.name}`} confirm={`Delete the listing for ${c.name} and its reviews?`}><Trash2 className="h-4 w-4" /></ConfirmSubmit>
                          </form>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={count} path="/cms/businesses" params={{ q, status }} />
    </>
  );
}
