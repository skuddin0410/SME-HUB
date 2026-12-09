import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireCms, fmtDate } from "@/lib/cms";
import { groupBy } from "@/lib/cms-cleanup";
import { BTN_OUTLINE, Card, Empty, PageHeader } from "@/components/cms/ui";

export const metadata = { title: "Possible duplicate accounts" };
type Dup = { id: string; full_name: string; email: string; status: string; created_at: string; last_sign_in_at: string | null; dup_key: string };

/** CMS Phase 6d (Dec 9, SK): active members with the same name, who may have signed up twice. Admins only. */
export default async function MemberDuplicates() {
  const { supabase } = await requireCms("admin");
  const { data } = await supabase.rpc("cms_member_duplicates");
  const groups = groupBy((data ?? []) as Dup[], (d) => d.dup_key);
  return (
    <>
      <Link href="/cms/members" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-3.5 w-3.5" /> All members</Link>
      <PageHeader title="Possible duplicate accounts" description="Active members with the same name. Open a pair to compare them; merge only when it’s clearly the same person." />
      {groups.length === 0 ? <Card><Empty>No possible duplicates right now.</Empty></Card> : groups.map((g) => (
        <Card key={g[0].dup_key} flush title={`${g[0].full_name} (${g.length} accounts)`}>
          <ul className="divide-y divide-zinc-100">
            {g.map((d, i) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[0.875rem]">
                <span className="min-w-0 flex-1">
                  <Link href={`/cms/members/${d.id}`} className="block truncate font-semibold text-zinc-900 hover:underline">{d.email}</Link>
                  <span className="block text-[0.8125rem] text-zinc-500">Joined {fmtDate(d.created_at)} · {d.last_sign_in_at ? `last signed in ${fmtDate(d.last_sign_in_at)}` : "never signed in"}</span>
                </span>
                {i > 0 && <Link href={`/cms/members/merge?a=${g[0].id}&b=${d.id}`} className={`${BTN_OUTLINE} h-8 px-2.5`}>Compare with the first</Link>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}
