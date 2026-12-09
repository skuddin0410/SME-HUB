import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { requireCms, isUuid } from "@/lib/cms";
import { mergeLines } from "@/lib/cms-cleanup";
import { cmsMergeCompanies } from "@/app/cms/cleanup-actions";
import { MergeConfirm, MergePicker } from "@/components/cms/merge-kit";
import { Badge, BTN_OUTLINE, Card } from "@/components/cms/ui";
import { bizStatus } from "@/lib/cms-business-status";

export const metadata = { title: "Merge business pages" };

type Co = { id: string; name: string; slug: string; status: string; website: string | null; city: string | null; province: string | null; logo_url: string | null; description: string | null; official: boolean; owner: { full_name: string } | null };
const FIELDS: [keyof Co, string][] = [["website", "Website"], ["city", "City"], ["province", "Province"], ["logo_url", "Logo"], ["description", "Description"]];
const shown = (k: keyof Co, v: unknown) => (!v ? "—" : k === "logo_url" ? "Yes" : String(v).length > 60 ? `${String(v).slice(0, 60)}…` : String(v));

/** CMS Phase 6d (Dec 9, SK): compare two business pages and merge the second into the first. */
export default async function MergeBusinesses({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const { a, b } = await searchParams;
  if (!isUuid(a)) notFound();
  const { supabase } = await requireCms("business");
  const ids = isUuid(b) ? [a, b] : [a];
  const { data } = await supabase.from("companies").select("id, name, slug, status, website, city, province, logo_url, description, official, owner:profiles!companies_owner_id_fkey(full_name)").in("id", ids);
  const rows = (data ?? []) as unknown as Co[];
  const keep = rows.find((c) => c.id === a);
  if (!keep) notFound();
  const drop = isUuid(b) ? rows.find((c) => c.id === b) : undefined;

  const Back = <Link href={`/cms/businesses/${a}`} className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-3.5 w-3.5" /> {keep.name}</Link>;
  if (!drop) {
    return (
      <>
        {Back}
        <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">Merge “{keep.name}” with another page</h1>
        <Card title="Find the other page"><MergePicker kind="business" from={keep.id} placeholder="Search business pages by name" /></Card>
      </>
    );
  }

  const { data: prev } = await supabase.rpc("cms_merge_preview", { p_kind: "company", p_id: drop.id });
  const { lines, other } = mergeLines((prev ?? {}) as Record<string, number>, "company");
  const filled = FIELDS.filter(([k]) => !keep[k] && drop[k]).map(([, l]) => l.toLowerCase());

  const Side = ({ c, isKeep }: { c: Co; isKeep: boolean }) => (
    <div className={`rounded-2xl border bg-white p-4 ${isKeep ? "border-2 border-blue-600 bg-blue-50/30" : "border-zinc-200"}`}>
      <Badge tone={isKeep ? "blue" : "zinc"}>{isKeep ? "Keep this one" : "Merge into the other"}</Badge>
      <h2 className="mt-2 font-jakarta text-[1rem] font-extrabold text-zinc-950">{c.name}{c.official && <span className="ml-2 align-middle"><Badge tone="blue">Official</Badge></span>}</h2>
      <p className="text-[0.8125rem] text-zinc-500">/businesses/{c.slug} · {bizStatus(c.status).label}{c.owner ? ` · Owner: ${c.owner.full_name}` : ""}</p>
      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-[0.8438rem]">
        {FIELDS.map(([k, l]) => (
          <div key={k} className="contents">
            <dt className="text-zinc-500">{l}</dt>
            <dd className={`min-w-0 break-words ${isKeep && !c[k] && drop[k] ? "font-semibold text-emerald-700" : "text-zinc-800"}`}>{isKeep && !c[k] && drop[k] ? "Filled from the other page" : shown(k, c[k])}</dd>
          </div>
        ))}
      </dl>
    </div>
  );

  return (
    <>
      {Back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">Merge two business pages</h1>
        <Link href={`/cms/businesses/merge?a=${drop.id}&b=${keep.id}`} className={BTN_OUTLINE}><ArrowLeftRight className="h-4 w-4" /> Swap: keep the other one</Link>
      </div>
      <div className="grid gap-4 md:grid-cols-2"><Side c={keep} isKeep /><Side c={drop} isKeep={false} /></div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card title="What moves to the page you keep">
          <ul className="list-disc space-y-1 pl-5 text-[0.875rem] text-zinc-700">
            {lines.length ? <li>{lines.join(", ")}{other ? `, and ${other} more ${other === 1 ? "item" : "items"} (views, history)` : ""}</li> : <li>Nothing is linked to “{drop.name}”{other ? ` except ${other} ${other === 1 ? "item" : "items"} (views, history)` : ""}.</li>}
            <li>Anything both pages had (someone who followed both) stays once.</li>
            {filled.length > 0 && <li>Empty fields are filled from the other page (here: {filled.join(", ")}).</li>}
          </ul>
          <p className="mt-2 text-[0.8125rem] text-zinc-500">Then “{drop.name}” is deleted, and /businesses/{drop.slug} sends visitors to the page you keep. This can’t be undone.</p>
        </Card>
        <Card title="Merge">
          <MergeConfirm action={cmsMergeCompanies.bind(null, keep.id, drop.id)} button="Merge pages" />
        </Card>
      </div>
    </>
  );
}
