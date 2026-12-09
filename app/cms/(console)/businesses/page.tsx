import Link from "next/link";
import { FileSpreadsheet, Plus } from "lucide-react";
import { requireCms, pageOf, rangeOf, cleanSearch, fmtDate, CMS_PAGE } from "@/lib/cms";
import { ConfirmSubmit } from "@/components/cms/client";
import { BTN_OUTLINE, BTN_PRIMARY, Badge, Card, Empty, Filters, INPUT, PageHeader, Pager, Person, SELECT } from "@/components/cms/ui";
import { BIZ_STATUSES, bizStatus, statusFilter } from "@/lib/cms-business-status";
import { cmsBulkCompanyStatus, cmsDeleteCompany, cmsPublishAllDrafts, cmsPublishCompany } from "@/app/cms/actions";
import { BulkBar } from "@/components/cms/bulk-bar";
import { MenuAction, MenuLink, RowMenu } from "@/components/cms/list-kit";
import { isImportAdmin } from "@/lib/import/guard";
import { categoryCheck, cityCheck } from "@/lib/cms-cities";
import { cmsFixCity } from "@/app/cms/launch-actions";

export const metadata = { title: "Business listings" };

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
  official: boolean;
};
type Check = { id: string; issues: string[]; dup_key: string | null; dup_count: number };

export default async function CmsBusinesses({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; status?: string; check?: string }> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const q = cleanSearch(sp.q);
  const status = statusFilter(sp.status);
  const check = sp.check === "fix" || sp.check === "dupes" ? sp.check : "";
  const { supabase } = await requireCms("business");
  // CMS Phase 6d: what needs fixing on each page, and pages that may be the same business
  const { data: checkRows } = await supabase.rpc("cms_business_checks");
  const checks = new Map(((checkRows ?? []) as Check[]).map((c) => [c.id, c]));
  // CMS review R2: city spelling and the catch-all category, checked here against the Canadian city list
  const { data: places } = await supabase.from("companies").select("id, city, category").neq("status", "deleted").limit(5000);
  const cityFix = new Map<string, { issue: string; fix: string | null }>();
  for (const c of (places ?? []) as { id: string; city: string | null; category: string | null }[]) {
    const cc = cityCheck(c.city);
    if (cc) cityFix.set(c.id, cc);
    const cat = categoryCheck(c.category);
    const cur = checks.get(c.id) ?? { id: c.id, issues: [], dup_key: null, dup_count: 0 };
    checks.set(c.id, { ...cur, issues: [...cur.issues, ...(cc ? [cc.issue] : []), ...(cat ? [cat] : [])] });
  }
  const fixCount = [...checks.values()].filter((c) => c.issues.length).length;
  const dupeIds = [...checks.values()].filter((c) => c.dup_count > 1).sort((x, y) => (x.dup_key ?? "").localeCompare(y.dup_key ?? "")).map((c) => c.id);
  let query = supabase
    .from("companies")
    .select("id, slug, name, category, sub, city, province, logo_url, status, created_at, official, owner:profiles!companies_owner_id_fkey(id, full_name, avatar_url), company_reviews(rating)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(...rangeOf(page));
  if (status) query = query.eq("status", status);
  else query = query.neq("status", "deleted"); // Dec 9 (SK): deleted pages sit in the trash (Undo), not in the list
  if (check === "fix") query = query.in("id", [...checks.values()].filter((c) => c.issues.length).map((c) => c.id).concat("00000000-0000-0000-0000-000000000000"));
  if (check === "dupes") query = query.in("id", dupeIds.concat("00000000-0000-0000-0000-000000000000"));
  if (q) query = query.or(`name.ilike.%${q}%,category.ilike.%${q}%,description.ilike.%${q}%`);
  const [{ data, count, error }, canImport] = await Promise.all([query, isImportAdmin(supabase)]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  if (check === "dupes") rows.sort((x, y) => dupeIds.indexOf(x.id) - dupeIds.indexOf(y.id));
  const otherInGroup = (id: string) => { const k = checks.get(id)?.dup_key; return dupeIds.find((d) => d !== id && checks.get(d)?.dup_key === k); };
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
        <select name="check" defaultValue={check} aria-label="Checks" className={SELECT}>
          <option value="">Any</option>
          <option value="fix">Needs fixing ({fixCount})</option>
          <option value="dupes">Possible duplicates ({dupeIds.length})</option>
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
                  <th className="w-12 px-3 py-2.5 text-right text-[0.75rem] font-semibold uppercase tracking-wide text-zinc-500"><span className="sr-only">Actions</span></th>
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
                            {c.official && <span className="mt-0.5 inline-block rounded-full bg-blue-50 px-2 text-[0.6875rem] font-bold text-blue-900 ring-1 ring-blue-200">Official CanadianSME page</span>}
                            <span className="block max-w-[16rem] truncate text-[0.75rem] text-zinc-500">/businesses/{c.slug}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-3 align-middle text-zinc-700">{c.category || "—"}{c.sub ? <span className="block text-[0.75rem] text-zinc-500">{c.sub}</span> : null}</td>
                      <td className="px-3 py-3 align-middle text-zinc-700">
                        <span className="whitespace-nowrap">{[c.city, c.province].filter(Boolean).join(", ") || "—"}</span>
                        {(checks.get(c.id)?.issues ?? []).map((i) => <span key={i} className="mt-1 block w-fit rounded-md bg-amber-50 px-1.5 text-[0.75rem] text-amber-800">{i}</span>)}
                        {cityFix.get(c.id)?.fix && (
                          <form action={cmsFixCity.bind(null, c.id, cityFix.get(c.id)!.fix!)} className="mt-1">
                            <ConfirmSubmit className="rounded-md border border-zinc-300 bg-white px-1.5 text-[0.75rem] font-semibold text-zinc-800 hover:bg-zinc-50" confirm={`Change the city of ${c.name} from “${c.city}” to “${cityFix.get(c.id)!.fix}”?`}>
                              Change to {cityFix.get(c.id)!.fix}
                            </ConfirmSubmit>
                          </form>
                        )}
                        {(checks.get(c.id)?.dup_count ?? 0) > 1 && <span className="mt-1 block w-fit rounded-md bg-amber-50 px-1.5 text-[0.75rem] text-amber-800">Possible duplicate ({(checks.get(c.id)?.dup_count ?? 1) - 1} more)</span>}
                      </td>
                      <td className="px-3 py-3 align-middle"><Person person={c.owner} size={24} /></td>
                      <td className="px-3 py-3 align-middle"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-zinc-600">{fmtDate(c.created_at)}{avg ? <span className="block text-[0.75rem] text-zinc-500">{avg}★ ({ratings.length} {ratings.length === 1 ? "review" : "reviews"})</span> : null}</td>
                      <td className="px-3 py-3 text-right align-middle">
                        <RowMenu label={c.name}>
                          <MenuLink href={`/cms/businesses/${c.id}`}>Open</MenuLink>
                          <MenuLink href={`${hub}/businesses/${c.slug}`} external>View on hub ↗</MenuLink>
                          {otherInGroup(c.id) && <MenuLink href={`/cms/businesses/merge?a=${c.id}&b=${otherInGroup(c.id)}`}>Compare and merge</MenuLink>}
                          {st.canPublish && (
                            <MenuAction action={cmsPublishCompany.bind(null, c.id)} confirm={`Publish ${c.name}? It will show in the business directory for everyone.`}>Publish</MenuAction>
                          )}
                          <MenuAction danger action={cmsDeleteCompany.bind(null, c.id)} confirm={`Delete the page for ${c.name}? You can undo this for 10 seconds.`}>Delete…</MenuAction>
                        </RowMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={count} path="/cms/businesses" params={{ q, status, check }} />
    </>
  );
}
