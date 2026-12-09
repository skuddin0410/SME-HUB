import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCms, isUuid } from "@/lib/cms";
import "@/components/zip/hub-styles";
import "@/styles/cms-zip.css";
import { BusinessManager } from "@/components/business-manager";

export const metadata = { title: "Edit business" };
export const dynamic = "force-dynamic";

/**
 * CMS Business listings → Edit: the full business editor (every field and option the owner has), plus the team's
 * status, owner and delete controls under "Status and owner". Saves stay on this page.
 */
export default async function CmsBusinessEditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; saved?: string }> }) {
  const { id } = await params;
  const { tab, saved } = await searchParams;
  if (!isUuid(id)) notFound();
  await requireCms("business");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/cms/businesses" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Business listings
        </Link>
        {saved === "1" && <p role="status" className="rounded-full bg-emerald-50 px-3 py-1 text-[0.8125rem] font-medium text-emerald-700">Saved</p>}
      </div>
      <div className="cmszip">
        <BusinessManager by={{ id }} tab={tab} cms />
      </div>
    </div>
  );
}
