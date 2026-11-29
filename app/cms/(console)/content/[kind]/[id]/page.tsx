import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { contentKind } from "@/lib/cms-content";
import { Card, PageHeader } from "@/components/cms/ui";
import { ContentForm, DeleteContent, StatusButtons } from "@/components/cms/content-form";
import { loadOptions } from "@/lib/cms-content-server";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const k = contentKind((await params).kind);
  return { title: k ? `Edit ${k.noun}` : "Content" };
}

export default async function CmsContentEdit({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const p = await params;
  const k = contentKind(p.kind);
  if (!k) notFound();
  const id = decodeURIComponent(p.id);
  if (!/^[a-z0-9-]{1,80}$/i.test(id)) notFound();
  const { supabase } = await requireCms();
  const cols = [...new Set([k.idCol, ...k.select.split(",").map((s) => s.trim()), ...k.fields.map((f) => f.key)])].join(", ");
  const [{ data: row }, options] = await Promise.all([supabase.from(k.table).select(cols).eq(k.idCol, id).maybeSingle(), loadOptions(supabase, k)]);
  if (!row) notFound();
  const r = row as unknown as Record<string, unknown>;
  const title = String(r[k.cols[0].key] ?? r[k.idCol]);
  const view = k.view ? k.view.replace("{slug}", encodeURIComponent(String(r.slug ?? ""))).replace("{id}", encodeURIComponent(id)) : null;
  return (
    <>
      <Link href={`/cms/content/${k.slug}`} className="flex items-center gap-1 text-[0.8438rem] text-zinc-500 hover:text-zinc-900"><ChevronLeft className="h-4 w-4" /> {k.title}</Link>
      <PageHeader title={title} description={`Editing a ${k.noun}. Changes are recorded in the Audit log.`}
        actions={view ? <a href={view} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[0.875rem] text-zinc-600 hover:text-zinc-900">View on the hub <ExternalLink className="h-3.5 w-3.5" /></a> : undefined} />
      {k.rpcStatus && (
        <Card title="Status">
          <p className="mb-3 text-[0.875rem] text-zinc-600">Now: <b>{String(r[k.status?.key ?? "status"] ?? "")}</b></p>
          <StatusButtons slug={k.slug} id={id} current={String(r[k.status?.key ?? "status"] ?? "")} options={k.rpcStatus.options} />
        </Card>
      )}
      {k.fields.length > 0 && (
        <Card title="Details">
          <ContentForm slug={k.slug} id={id} fields={k.fields} row={r} options={options} />
        </Card>
      )}
      {k.remove && (
        <Card title="Delete">
          <DeleteContent slug={k.slug} id={id} noun={k.noun} />
        </Card>
      )}
    </>
  );
}
