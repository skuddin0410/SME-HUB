import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { Card, Empty, PageHeader } from "@/components/cms/ui";
import { AddBusiness } from "@/components/cms/add-business";
import { importLists, isImportAdmin } from "@/lib/import/guard";

export const metadata = { title: "Add a business" };
export const dynamic = "force-dynamic";

/** CMS › Business listings › Add a business: one business and its owner, typed in by hand. Admins only. */
export default async function CmsAddBusiness() {
  const { supabase } = await requireCms();
  const back = (
    <Link href="/cms/businesses" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900">
      <ArrowLeft className="h-3.5 w-3.5" /> Business listings
    </Link>
  );
  if (!(await isImportAdmin(supabase))) {
    return (
      <>
        {back}
        <PageHeader title="Add a business" />
        <Card><Empty>Admins only. Ask an admin to add a business.</Empty></Card>
      </>
    );
  }
  const lists = await importLists(supabase);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      {back}
      <PageHeader title="Add a business" description="Add one business page by hand, with the same checks as Import from Excel. The owner gets an account and a one-time link to choose their own password." />
      <AddBusiness categories={lists.categories} specialities={lists.specialities} />
    </div>
  );
}
