import Link from "next/link";
import { requireCms } from "@/lib/cms";
import { CONTENT } from "@/lib/cms-content";
import { Card, PageHeader } from "@/components/cms/ui";

export const metadata = { title: "Content" };

/** Every kind of Hub content the team can manage here, with how many there are. */
export default async function CmsContent() {
  const { supabase } = await requireCms("content");
  const counts = await Promise.all(CONTENT.map((k) => supabase.from(k.table).select(k.idCol, { count: "exact", head: true })));
  return (
    <>
      <PageHeader title="Content" description="Find, edit, add and delete Hub content. Posts, comments, groups and business pages have their own pages in the menu." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {CONTENT.map((k, i) => (
          <Link key={k.slug} href={`/cms/content/${k.slug}`} className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
            <Card>
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold text-zinc-900">{k.title}</p>
                <span className="text-[0.875rem] font-semibold text-zinc-500">{(counts[i].count ?? 0).toLocaleString("en-CA")}</span>
              </div>
              <p className="text-[0.8438rem] text-zinc-500">{k.text}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
