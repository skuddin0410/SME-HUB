import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireCms, fmtDate, type CmsUser } from "@/lib/cms";
import { looksJunk } from "@/lib/cms-launch";
import { cmsSetDemoOnSite } from "@/app/cms/actions";
import { cmsDeleteDemo, cmsDeleteJunk } from "@/app/cms/launch-actions";
import { ConfirmSubmit } from "@/components/cms/client";
import { TypedConfirm } from "@/components/cms/launch-kit";
import { BTN_OUTLINE, BTN_PRIMARY, Card, Empty, PageHeader, SELECT } from "@/components/cms/ui";

export const metadata = { title: "Launch clean-up" };
export const dynamic = "force-dynamic";

type Inv = { accounts: number; groups: number; group_real_posts: number; reviews: number; sale: number; businesses: number; courses: number; picks: number; posts: number };
type TeamRow = { user_id: string; full_name: string; email: string; role: string };

/** CMS review R1 (Dec 10, SK): everything the demo accounts own, in one place, and likely junk sign-ups. Admins only. */
export default async function LaunchCleanup() {
  const { supabase } = await requireCms("admin");
  const [{ data: inv }, { data: setting }, { data: users }, { data: team }] = await Promise.all([
    supabase.rpc("cms_demo_inventory"),
    supabase.from("hub_settings").select("value").eq("key", "demo").maybeSingle(),
    supabase.rpc("cms_users", { p_limit: 1000 }),
    supabase.rpc("cms_team"),
  ]);
  const d = (inv ?? {}) as Inv;
  const shown = (setting?.value as { show?: boolean } | null)?.show !== false;
  const all = (users ?? []) as CmsUser[];
  const junk = all.filter((u) => !u.is_sample && u.role === "member" && looksJunk(u.full_name));
  const owners = (team ?? []) as TeamRow[];
  const tiles: [number, string][] = [
    [d.accounts, "demo accounts"], [d.groups, "groups (kept, new owner)"], [d.reviews, "reviews"], [d.sale, "businesses for sale"],
    [d.businesses, "business pages"], [d.courses, "demo courses"], [d.picks, "Entrepreneur / Business of the Day picks"], [d.posts, "posts and comments"],
  ];
  return (
    <>
      <Link href="/cms/members" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-3.5 w-3.5" /> All members</Link>
      <PageHeader title="Launch clean-up" description="Everything the demo accounts own, and sign-ups that look like junk. Nothing changes until you confirm." />
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-[0.875rem]">
        <p className="min-w-0 flex-1">
          <b>Demo accounts on the site: {shown ? "shown" : "hidden"}.</b>{" "}
          {shown ? `Members can see the ${d.accounts ?? 0} demo accounts and everything below.` : "Members don’t see them or anything below; the team still does."}
        </p>
        <form action={cmsSetDemoOnSite.bind(null, !shown)}>
          <ConfirmSubmit className={shown ? BTN_PRIMARY : BTN_OUTLINE} confirm={shown ? "Hide every demo account and its content from members?" : "Show the demo accounts and their content to members again?"}>
            {shown ? "Hide demo content" : "Show demo content again"}
          </ConfirmSubmit>
        </form>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {tiles.map(([n, l]) => (
          <div key={l} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
            <div className="font-jakarta text-[1.375rem] font-extrabold text-zinc-950">{(n ?? 0).toLocaleString("en-CA")}</div>
            <div className="text-[0.8125rem] text-zinc-500">{l}</div>
          </div>
        ))}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card flush title={`Likely junk sign-ups (${junk.length})`}>
          {junk.length === 0 ? <Empty>None found.</Empty> : (
            <ul className="divide-y divide-zinc-100">
              {junk.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[0.875rem]">
                  <span className="min-w-0 flex-1">
                    <Link href={`/cms/members/${u.id}`} className="block truncate font-semibold text-zinc-900 hover:underline">{u.full_name || "No name"}</Link>
                    <span className="block truncate text-[0.8125rem] text-zinc-500">{u.email} · joined {fmtDate(u.created_at)} · {u.email_confirmed_at ? "email confirmed" : "never confirmed"} · {u.posts} posts</span>
                  </span>
                  <form action={cmsDeleteJunk.bind(null, u.id)}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`} confirm={`Delete the account “${u.full_name || u.email}” and everything it posted? This can’t be undone.`}>Delete…</ConfirmSubmit></form>
                </li>
              ))}
            </ul>
          )}
          <p className="px-4 pb-3 text-[0.75rem] text-zinc-500">A hint only: names that look like keyboard mashing. Check each one before deleting.</p>
        </Card>
        <Card title="Delete all demo content">
          {(d.accounts ?? 0) === 0 ? <p className="text-[0.875rem] text-zinc-500">There are no demo accounts.</p> : (
            <div className="grid gap-2">
              <p className="text-[0.8438rem] text-zinc-600">
                Deletes the {d.accounts} demo accounts and what they own (posts, reviews, listings, business pages, picks). Their {d.groups} groups are not deleted:
                they move to the account you choose{d.group_real_posts ? `, so the ${d.group_real_posts} posts real members wrote in them stay` : ""}. This can’t be undone.
              </p>
              <TypedConfirm action={cmsDeleteDemo} word="DELETE DEMO" button="Delete demo content">
                <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">Who owns the demo groups from now on
                  <select name="owner" required defaultValue="" className={`${SELECT} font-normal`}>
                    <option value="" disabled>Choose a team account…</option>
                    {owners.map((o) => <option key={o.user_id} value={o.user_id}>{o.full_name} ({o.email})</option>)}
                  </select>
                </label>
              </TypedConfirm>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
