import Link from "next/link";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { requireCms, pageOf, cleanSearch, fmtDate, timeAgo, CMS_PAGE, type CmsUser } from "@/lib/cms";
import { CMS_PLANS, planLabel } from "@/lib/cms-words";
import { Badge, BTN_OUTLINE, Card, Empty, Filters, INPUT, PageHeader, Pager, Person, PLAN_TONE, SELECT, TABLE, TD, TH } from "@/components/cms/ui";
import { ConfirmSubmit } from "@/components/cms/client";
import { AllBox, MemberBulkBar, RowBox } from "@/components/cms/members-client";
import { cmsBulkMembers, cmsSetDemoOnSite, cmsSuspendMembers } from "@/app/cms/actions";
import { demoFilter } from "@/lib/cms-members";

export const metadata = { title: "Members" };


type Params = { q?: string; status?: string; role?: string; plan?: string; confirmed?: string; demo?: string; page?: string; deleted?: string };
const FORM = "member-bulk";

export default async function CmsMembers({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const { supabase, role } = await requireCms("members");
  const admin = role === "admin";
  const pick = (v: string | undefined, ok: string[]) => (v && ok.includes(v) ? v : "");
  const params = {
    q: cleanSearch(sp.q),
    status: pick(sp.status, ["active", "suspended"]),
    role: pick(sp.role, ["member", "admin"]),
    plan: pick(sp.plan, Object.keys(CMS_PLANS)),
    confirmed: pick(sp.confirmed, ["yes", "no"]),
    demo: demoFilter(sp.demo),
  };
  const { data, error } = await supabase.rpc("cms_users", {
    p_search: params.q,
    p_status: params.status,
    p_role: params.role,
    p_plan: params.plan,
    p_confirmed: params.confirmed,
    p_demo: params.demo,
    p_limit: CMS_PAGE,
    p_offset: (page - 1) * CMS_PAGE,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as CmsUser[];
  const total = rows[0]?.total ?? 0;
  // Dec 9 (SK): real members and demo accounts are counted apart; one switch shows or hides demo accounts on the site
  const [{ count: real }, { count: demo }, { data: demoSetting }] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_sample", false),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_sample", true),
    supabase.from("hub_settings").select("value").eq("key", "demo").maybeSingle(),
  ]);
  const demoOnSite = (demoSetting?.value as { show?: boolean } | null)?.show !== false;

  return (
    <>
      <PageHeader
        title="Members"
        description={`${(real ?? 0).toLocaleString("en-CA")} real ${real === 1 ? "member" : "members"} · ${(demo ?? 0).toLocaleString("en-CA")} demo ${demo === 1 ? "account" : "accounts"}${params.demo ? "" : " hidden from this list"}`}
        actions={role === "admin" ? <span className="flex flex-wrap gap-2"><Link href="/cms/members/launch" className={BTN_OUTLINE}>Launch clean-up</Link><Link href="/cms/members/duplicates" className={BTN_OUTLINE}>Possible duplicates</Link></span> : undefined}
      />
      <div className={`flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-[0.875rem] ${demoOnSite ? "border-amber-200 bg-amber-50 text-amber-900" : "border-zinc-200 bg-white text-zinc-700"}`}>
        <p className="min-w-0 flex-1">
          <b>Demo accounts on the site: {demoOnSite ? "shown" : "hidden"}.</b>{" "}
          {demoOnSite
            ? "Members see the demo accounts and everything they posted. Hide them when SMB Circle launches."
            : "Members don’t see demo accounts or anything they posted. The team still sees them here."}
        </p>
        {admin && <form action={cmsSetDemoOnSite.bind(null, !demoOnSite)}>
          <ConfirmSubmit
            className={BTN_OUTLINE}
            confirm={demoOnSite ? `Hide all ${demo ?? 0} demo accounts from the site? Their profiles, posts, comments, groups and businesses disappear for members straight away. You can show them again.` : `Show the ${demo ?? 0} demo accounts on the site again?`}
          >
            {demoOnSite ? "Hide demo accounts" : "Show demo accounts"}
          </ConfirmSubmit>
        </form>}
      </div>
      {sp.deleted && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[0.875rem] text-emerald-800">The account was deleted.</p>}
      <Filters reset="/cms/members">
        <label className="sr-only" htmlFor="m-q">Search</label>
        <input id="m-q" name="q" defaultValue={params.q} placeholder="Name, email, headline or city" className={`${INPUT} min-w-[13.75rem] flex-1`} />
        <select name="plan" defaultValue={params.plan} aria-label="Plan" className={SELECT}>
          <option value="">Any plan</option>
          {Object.entries(CMS_PLANS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <select name="status" defaultValue={params.status} aria-label="Status" className={SELECT}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <select name="role" defaultValue={params.role} aria-label="Role" className={SELECT}>
          <option value="">Any role</option>
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <select name="confirmed" defaultValue={params.confirmed} aria-label="Email confirmed" className={SELECT}>
          <option value="">Email: any</option>
          <option value="yes">Confirmed</option>
          <option value="no">Not confirmed</option>
        </select>
        <select name="demo" defaultValue={params.demo} aria-label="Demo accounts" className={SELECT}>
          <option value="">Demo: hidden</option>
          <option value="all">Demo: show all</option>
          <option value="only">Demo accounts only</option>
        </select>
      </Filters>

      <MemberBulkBar formId={FORM} bulk={cmsBulkMembers} suspend={cmsSuspendMembers} exportTo="/cms/members/export" demoView={params.demo === "only"} plans={CMS_PLANS} admin={admin} />

      <Card flush>
        {rows.length === 0 ? (
          <Empty>No members match these filters.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead>
                <tr>
                  <th className={`${TH} w-10`}>
                    <AllBox formId={FORM} />
                  </th>
                  <th className={TH}>Member</th>
                  <th className={TH}>Email</th>
                  <th className={TH}>Plan</th>
                  <th className={TH}>Status</th>
                  <th className={`${TH} text-right`}>Posts</th>
                  <th className={`${TH} text-right`}>Connections</th>
                  <th className={TH}>Joined</th>
                  <th className={TH}>Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id} className={`hover:bg-zinc-50/70 has-[:checked]:bg-[#EAF3FB] ${m.is_sample ? "text-zinc-400" : ""}`}>
                    <td className={TD}>
                      <RowBox formId={FORM} id={m.id} label={m.full_name || m.email} />
                    </td>
                    <td className={`${TD} max-w-[17.5rem]`}>
                      <Person person={m} sub={m.headline || m.location || undefined} />
                    </td>
                    <td className={TD}>
                      <span className="flex items-center gap-1.5">
                        {m.email_confirmed_at ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Email confirmed" />
                        ) : (
                          <CircleDashed className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Email not confirmed" />
                        )}
                        <a href={`mailto:${m.email}`} className="truncate text-zinc-800 hover:underline">{m.email}</a>
                      </span>
                      {m.provider !== "email" && <span className="text-[0.7812rem] capitalize text-zinc-500">via {m.provider}</span>}
                    </td>
                    <td className={TD}>
                      <Badge tone={PLAN_TONE[m.member_type]}>{planLabel(m.member_type)}</Badge>
                    </td>
                    <td className={TD}>
                      <span className="flex flex-wrap gap-1">
                        {m.status === "suspended" ? <Badge tone="rose">Suspended</Badge> : <Badge tone="green">Active</Badge>}
                        {m.is_sample && <Badge tone="blue">Demo</Badge>}
                        {m.role !== "member" && <Badge tone="violet">{m.role === "admin" ? "Admin" : m.role === "moderator" ? "Moderator" : "Editor"}</Badge>}
                      </span>
                    </td>
                    <td className={`${TD} text-right tabular-nums`}>{m.posts}</td>
                    <td className={`${TD} text-right tabular-nums`}>{m.connections}</td>
                    <td className={`${TD} whitespace-nowrap text-zinc-600`}>{fmtDate(m.created_at)}</td>
                    <td className={`${TD} whitespace-nowrap text-zinc-600`}>{timeAgo(m.last_sign_in_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Pager page={page} size={CMS_PAGE} shown={rows.length} total={total} path="/cms/members" params={params} />
      <p className="text-[0.8125rem] text-zinc-500">
        Tip: tick members to act on many at once, or open one to edit their profile, send a set-up link or suspend with a reason. <Link href="/cms/staff" className="font-semibold text-blue-600 hover:underline">Manage admins</Link>
      </p>
    </>
  );
}
