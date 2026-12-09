import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { Card, Empty, PageHeader } from "@/components/cms/ui";
import { ImportClient, type HistoryJob } from "@/components/cms/import-client";
import { isImportAdmin } from "@/lib/import/guard";
import { serviceClient } from "@/lib/supabase/service";

export const metadata = { title: "Import companies from Excel" };
export const dynamic = "force-dynamic";

/** CMS › Businesses › Import from Excel: upload, check, import and share each owner's set-up link. Admins only. */
export default async function CmsImport() {
  const { supabase, userId } = await requireCms("business");
  const back = (
    <Link href="/cms/businesses" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900">
      <ArrowLeft className="h-3.5 w-3.5" /> Business listings
    </Link>
  );
  if (!(await isImportAdmin(supabase))) {
    return (
      <>
        {back}
        <PageHeader title="Import companies from Excel" />
        <Card><Empty>Admins only. Ask an admin to import companies.</Empty></Card>
      </>
    );
  }
  const { data } = await supabase
    .from("import_jobs")
    .select("id, created_at, created_by, created_by_name, file_name, row_count, draft, status, error")
    .order("created_at", { ascending: false })
    .limit(20);
  const history = (data ?? []) as HistoryJob[];
  return (
    <>
      {back}
      <PageHeader title="Import companies from Excel" description="Add up to 50 companies at once. Each owner gets an account and a one-time link to choose their own password." />
      <ImportClient history={history} me={userId} serverKey={!!serviceClient()} />
    </>
  );
}
