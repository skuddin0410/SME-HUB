import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCms, isUuid } from "@/lib/cms";
import "@/components/zip/hub-styles";
import "@/styles/cms-zip.css";
import { BusinessManager } from "@/components/business-manager";
import { cmsSetOfficial } from "@/app/cms/cleanup-actions";
import { ConfirmSubmit } from "@/components/cms/client";
import { MergePicker } from "@/components/cms/merge-kit";
import { BTN_OUTLINE, BTN_PRIMARY, Card } from "@/components/cms/ui";

export const metadata = { title: "Edit business" };
export const dynamic = "force-dynamic";

/**
 * CMS Business listings → Edit: the full business editor (every field and option the owner has), plus the team's
 * status, owner and delete controls under "Status and owner". Saves stay on this page.
 * CMS Phase 6d: the official mark (admins) and "Merge with another page" sit on the Status and owner tab too.
 */
export default async function CmsBusinessEditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; saved?: string }> }) {
  const { id } = await params;
  const { tab, saved } = await searchParams;
  if (!isUuid(id)) notFound();
  const { supabase, role } = await requireCms("business");
  const extra = tab === "publish"
    ? ((await supabase.from("companies").select("name, official").eq("id", id).maybeSingle()).data as { name: string; official: boolean } | null)
    : null;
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
      {extra && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title="Official CanadianSME page">
            <div className="grid gap-2">
              <p className="text-[0.875rem] text-zinc-700">
                {extra.official ? <>This page shows the <b>Official CanadianSME page</b> mark.</> : "This page doesn’t show the official mark."}
              </p>
              <p className="text-[0.8125rem] text-zinc-500">For pages CanadianSME runs itself. Members see the mark on the page, in the directory and in search. Owners can’t change it.</p>
              {role === "admin" ? (
                <form action={cmsSetOfficial.bind(null, id, !extra.official)}>
                  <ConfirmSubmit className={extra.official ? BTN_OUTLINE : BTN_PRIMARY} confirm={extra.official ? `Take the official mark off ${extra.name}?` : `Mark ${extra.name} as an official CanadianSME page? Members will see the mark everywhere this page shows.`}>
                    {extra.official ? "Remove the mark" : "Mark as official"}
                  </ConfirmSubmit>
                </form>
              ) : <p className="text-[0.8125rem] text-zinc-500">Only an admin can change this.</p>}
            </div>
          </Card>
          <Card title="Merge with another page">
            <p className="mb-2 text-[0.8438rem] text-zinc-600">Two pages for the same business? Find the other one to compare them side by side. Nothing changes until you confirm.</p>
            <MergePicker kind="business" from={id} placeholder="Search business pages by name" />
          </Card>
        </div>
      )}
    </div>
  );
}
