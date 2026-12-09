import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import { requireCms, pageOf, rangeOf, cleanSearch, fmtDate, CMS_PAGE } from "@/lib/cms";
import { contentKind, type Col, type ContentKind } from "@/lib/cms-content";
import { checkedStale, grantState } from "@/lib/grants-admin";
import { optionLabel } from "@/lib/cms-words";
import { loadOptions } from "@/lib/cms-content-server";
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, Empty, Filters, INPUT, PageHeader, Pager, Person, SELECT, TABLE, TD, TH, type Tone, TH_ACT, TD_ACT, TR } from "@/components/cms/ui";

type Sp = { q?: string; status?: string; pick?: string; page?: string; saved?: string; deleted?: string };
const TONE: Record<string, Tone> = { published: "green", open: "green", live: "green", draft: "zinc", pending: "amber", review: "amber", held: "amber", paused: "amber", offer: "blue", scheduled: "blue", closed: "zinc", sold: "violet", removed: "rose", hidden: "rose", sent_back: "rose" };

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  return { title: contentKind((await params).kind)?.title ?? "Content" };
}

/** A value in a list cell. */
function cell(c: Col, v: unknown, row: Record<string, unknown>, labels?: [string, string][]) {
  if (c.kind === "grant") {
    const st = grantState(!!v, row.closes_on as string | null);
    return st === "shown" ? <Badge tone="green">Shown</Badge> : st === "closed" ? <Badge tone="zinc">Hidden · closed</Badge> : <Badge tone="zinc">Hidden</Badge>;
  }
  if (c.kind === "checked") {
    return checkedStale(v as string | null) ? (
      <span className="font-semibold text-rose-700">● {String(v || "Never")} · re-check</span>
    ) : (
      <span className="text-emerald-700">{String(v)}</span>
    );
  }
  if (v === null || v === undefined || v === "") return <span className="text-zinc-400">—</span>;
  if (c.kind === "datetime") return fmtDate(String(v), true);
  if (c.kind === "date") return fmtDate(String(v));
  if (c.kind === "bool") return v ? <Badge tone="green">Yes</Badge> : <span className="text-zinc-400">No</span>;
  if (c.kind === "money") return Number(v) ? `$${Number(v).toLocaleString("en-CA")}` : "Free";
  // Dec 9 (SK): words, not raw values ("Getting started", not "start"), from the form's own option labels
  const word = optionLabel(v, labels);
  if (c.kind === "status") {
    const t = word ?? String(v).replace(/_/g, " ");
    return <Badge tone={TONE[String(v)] ?? "zinc"}>{t[0].toUpperCase() + t.slice(1)}</Badge>;
  }
  return word ?? String(v);
}

const viewHref = (k: ContentKind, row: Record<string, unknown>) =>
  k.view ? k.view.replace("{slug}", encodeURIComponent(String(row.slug ?? ""))).replace("{id}", encodeURIComponent(String(row[k.idCol] ?? ""))) : null;

export default async function CmsContentList({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<Sp> }) {
  const k = contentKind((await params).kind);
  if (!k) notFound();
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const q = cleanSearch(sp.q);
  const status = k.status?.options.includes(sp.status ?? "") ? sp.status! : "";
  const { supabase } = await requireCms("content");
  const loaded = await loadOptions(supabase, k);
  const labels: Record<string, [string, string][]> = Object.fromEntries(k.fields.map((f) => [f.key, f.options ?? loaded[f.key] ?? []]));
  const filterOpts = k.filter ? labels[k.filter] ?? [] : [];
  const pick = filterOpts.some(([v]) => v === sp.pick) ? sp.pick! : "";

  let query = supabase.from(k.table).select(k.select, { count: "exact" }).order(k.order.key, { ascending: k.order.ascending, nullsFirst: false }).range(...rangeOf(page, CMS_PAGE));
  if (q) query = query.or(k.search.map((c) => `${c}.ilike.*${q}*`).join(","));
  if (status && k.status) query = query.eq(k.status.key, status);
  if (pick && k.filter) query = query.eq(k.filter, pick);
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const statusWord = (s: string) => (k.status ? labels[k.status.key]?.find(([v]) => v === s)?.[1] : undefined) ?? s.replace(/_/g, " ");
  const filterLabel = k.fields.find((f) => f.key === k.filter)?.label.toLowerCase() ?? "";

  const ownerIds = k.owner ? [...new Set(rows.map((r) => r[k.owner!]).filter((v): v is string => typeof v === "string"))] : [];
  const { data: people } = ownerIds.length ? await supabase.from("profiles").select("id, full_name, avatar_url").in("id", ownerIds) : { data: [] };
  const who = new Map(((people ?? []) as { id: string; full_name: string; avatar_url: string | null }[]).map((p) => [p.id, p]));

  return (
    <>
      <PageHeader
        title={k.title}
        description={k.note ?? k.text}
        actions={
          k.create === true ? (
            <Link href={`/cms/content/${k.slug}/new`} className={BTN_PRIMARY}><Plus className="h-4 w-4" /> Add {k.noun}</Link>
          ) : typeof k.create === "string" ? (
            <a href={k.create} target="_blank" rel="noreferrer" className={BTN_OUTLINE}><Plus className="h-4 w-4" /> Add on the hub <ExternalLink className="h-3.5 w-3.5" /></a>
          ) : undefined
        }
      />
      {(sp.saved || sp.deleted) && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[0.875rem] text-emerald-800">
          {sp.saved ? "Saved. Members see the change now." : `The ${k.noun} was deleted.`} It’s in the Audit log.
        </p>
      )}
      <Filters reset={`/cms/content/${k.slug}`}>
        <input name="q" defaultValue={q} placeholder={`Search ${k.title.toLowerCase()}`} aria-label="Search" className={`${INPUT} w-64`} />
        {k.status && (
          <select name="status" defaultValue={status} aria-label="Status" className={SELECT}>
            <option value="">Any status</option>
            {k.status.options.map((s) => <option key={s} value={s}>{statusWord(s)}</option>)}
          </select>
        )}
        {filterOpts.length > 0 && (
          <select name="pick" defaultValue={pick} aria-label={filterLabel} className={SELECT}>
            <option value="">{`Any ${filterLabel} (${filterOpts.length})`}</option>
            {filterOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        )}
      </Filters>
      <Card flush>
        {rows.length === 0 ? (
          <Empty>{q || status || pick ? "Nothing matches." : `No ${k.noun}s yet.`}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead>
                <tr>
                  {k.cols.map((c) => <th key={c.key} className={TH}>{c.label}</th>)}
                  {k.owner && <th className={TH}>By</th>}
                  <th className={TH_ACT}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const id = String(r[k.idCol]);
                  const view = viewHref(k, r);
                  return (
                    <tr key={id} className={TR}>
                      {k.cols.map((c, i) => (
                        <td key={c.key} className={`${TD} ${i === 0 ? `${k.owner ? "max-w-[16rem]" : "max-w-[22rem]"} font-medium text-zinc-900` : "text-zinc-600"}`}>
                          {i === 0 ? <Link href={`/cms/content/${k.slug}/${encodeURIComponent(id)}`} className="block truncate hover:underline">{String(r[c.key] ?? "Untitled")}</Link> : cell(c, r[c.key], r, c.labels ?? labels[c.key])}
                        </td>
                      ))}
                      {k.owner && <td className={`${TD} max-w-[10rem] overflow-hidden`}><Person person={who.get(String(r[k.owner]))} size={24} /></td>}
                      <td className={TD_ACT}>
                        {view && <a href={view} target="_blank" rel="noreferrer" className="text-[0.8125rem] text-zinc-500 hover:text-zinc-900" aria-label={`View ${String(r[k.cols[0].key] ?? "")} on the hub`}><ExternalLink className="inline h-3.5 w-3.5" /></a>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={count} path={`/cms/content/${k.slug}`} params={{ q, status, pick }} />
    </>
  );
}
