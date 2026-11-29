import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { contentKind } from "@/lib/cms-content";
import { Card, PageHeader } from "@/components/cms/ui";
import { ContentForm } from "@/components/cms/content-form";
import { loadOptions } from "@/lib/cms-content-server";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const k = contentKind((await params).kind);
  return { title: k ? `Add ${k.noun}` : "Content" };
}

export default async function CmsContentNew({ params }: { params: Promise<{ kind: string }> }) {
  const k = contentKind((await params).kind);
  if (!k || k.create !== true) notFound();
  const { supabase } = await requireCms();
  const options = await loadOptions(supabase, k);
  const start: Record<string, unknown> = Object.fromEntries(k.fields.filter((f) => f.kind === "bool").map((f) => [f.key, f.key === "active"]));
  return (
    <>
      <Link href={`/cms/content/${k.slug}`} className="flex items-center gap-1 text-[0.8438rem] text-zinc-500 hover:text-zinc-900"><ChevronLeft className="h-4 w-4" /> {k.title}</Link>
      <PageHeader title={`Add ${k.noun}`} description="It goes live when you press Add. The addition is recorded in the Audit log." />
      <Card><ContentForm slug={k.slug} id={null} fields={k.fields} row={start} options={options} /></Card>
    </>
  );
}
