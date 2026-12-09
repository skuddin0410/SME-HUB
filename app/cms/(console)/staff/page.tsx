import { requireCms, timeAgo } from "@/lib/cms";
import { ConfirmSubmit } from "@/components/cms/client";
import { Badge, BTN_DANGER, BTN_PRIMARY, Card, Empty, INPUT, PageHeader, Person, SELECT, TABLE, TD, TH, TH_ACT, TD_ACT, TR } from "@/components/cms/ui";
import { cmsAddTeamMember, cmsRemoveTeamMember, cmsSetTeamRole } from "@/app/cms/actions";
import { ROLE_CAN, ROLE_CANNOT, ROLE_LABEL, TEAM_ROLES, isTeamRole, type TeamRole } from "@/lib/cms-roles";

export const metadata = { title: "Team" };

type Member = { user_id: string; full_name: string; avatar_url: string | null; headline: string; email: string; role: string; granted_at: string; last_sign_in_at: string | null };
const SHARED = /^(admin|info|team|hello|office)@/i;

/** CMS Phase 6a (Dec 9, SK): who can sign in to the CMS, and with which role. Admins only. */
export default async function CmsTeam() {
  const { supabase, userId } = await requireCms();
  const { data, error } = await supabase.rpc("cms_team");
  if (error) throw new Error(error.message);
  const team = (data ?? []) as Member[];
  const shared = team.filter((m) => SHARED.test(m.email));

  return (
    <>
      <PageHeader title="Team" description="People who can sign in to this CMS, and what each can do. Everyone should use their own login, so the audit log shows who did what." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-3">
          <Card flush>
            {team.length === 0 ? <Empty>Nobody is on the team.</Empty> : (
              <div className="overflow-x-auto">
                <table className={TABLE}>
                  <thead><tr><th className={TH}>Team member</th><th className={TH}>Email</th><th className={TH}>Role</th><th className={TH}>Last sign-in</th><th className={TH_ACT}><span className="sr-only">Access</span></th></tr></thead>
                  <tbody>
                    {team.map((m) => {
                      const me = m.user_id === userId;
                      const role = isTeamRole(m.role) ? m.role : "admin";
                      return (
                        <tr key={m.user_id} className={TR}>
                          <td className={`${TD} max-w-[15rem]`}>
                            <Person person={{ id: m.user_id, full_name: m.full_name || m.email, avatar_url: m.avatar_url }} sub={me ? "You" : m.headline} />
                          </td>
                          <td className={`${TD} text-zinc-700`}>
                            {m.email}{SHARED.test(m.email) && <span className="ml-1.5"><Badge tone="amber">Shared login</Badge></span>}
                          </td>
                          <td className={TD}>
                            {me ? <Badge tone="zinc">{ROLE_LABEL[role]}</Badge> : (
                              <div role="group" aria-label={`Role for ${m.full_name || m.email}`} className="inline-flex overflow-hidden rounded-lg border border-zinc-300">
                                {TEAM_ROLES.map((r) => (role === r ? (
                                  <span key={r} aria-current="true" className="bg-zinc-900 px-2.5 py-1 text-[0.8125rem] font-semibold text-white">{ROLE_LABEL[r]}</span>
                                ) : (
                                  <form key={r} action={cmsSetTeamRole.bind(null, m.user_id, r)}>
                                    <ConfirmSubmit className="bg-white px-2.5 py-1 text-[0.8125rem] font-semibold text-zinc-600 hover:bg-zinc-50"
                                      confirm={`Make ${m.full_name || m.email} ${r === "admin" ? "an admin? Admins can do everything, including changing the team." : `${r === "moderator" ? "a moderator" : "an editor"}?`}`}>
                                      {ROLE_LABEL[r as TeamRole]}
                                    </ConfirmSubmit>
                                  </form>
                                )
                                ))}
                              </div>
                            )}
                          </td>
                          <td className={`${TD} whitespace-nowrap text-zinc-600`}>{m.last_sign_in_at ? timeAgo(m.last_sign_in_at) : "Never"}</td>
                          <td className={TD_ACT}>
                            {me ? <span className="text-[0.8125rem] text-zinc-400">—</span> : (
                              <form action={cmsRemoveTeamMember.bind(null, m.user_id)}>
                                <ConfirmSubmit className={`${BTN_DANGER} h-8 px-2.5`} confirm={`Remove CMS access for ${m.full_name || m.email}? Their hub account stays.`}>Remove access</ConfirmSubmit>
                              </form>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {shared.length > 0 && team.length > shared.length && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[0.875rem] text-amber-900">
              The shared {shared.map((m) => m.email).join(" and ")} login hides who did what. Once everyone has their own login, remove its access.
            </p>
          )}
          {shared.length > 0 && team.length === shared.length && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[0.875rem] text-amber-900">
              Everyone is using the shared {shared[0].email} login, so the audit log can’t show who did what. Ask each team member to sign up with their own email, then add them here.
            </p>
          )}
        </div>

        <div className="grid content-start gap-3">
          <Card title="Add a team member">
            <form action={cmsAddTeamMember} className="grid gap-3">
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">
                Their SMB Circle email
                <input name="email" type="email" required placeholder="name@canadiansme.ca" className={INPUT} />
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">
                Role
                <select name="role" defaultValue="moderator" className={SELECT}>
                  {TEAM_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </label>
              <ConfirmSubmit className={BTN_PRIMARY} confirm="Give this person CMS access with the role you chose?">Give CMS access</ConfirmSubmit>
              <p className="text-[0.8125rem] leading-relaxed text-zinc-500">They must already have an SMB Circle account.</p>
            </form>
          </Card>
          {TEAM_ROLES.map((r) => (
            <section key={r} className="rounded-2xl border border-zinc-200 bg-white px-4 py-3">
              <h2 className="font-jakarta text-[0.9375rem] font-bold">{ROLE_LABEL[r]}</h2>
              <ul className="mt-1 list-disc pl-5 text-[0.8125rem] leading-relaxed text-zinc-700">
                {ROLE_CAN[r].map((x) => <li key={x}>{x}</li>)}
                {ROLE_CANNOT[r].map((x) => <li key={x} className="text-zinc-400"><span className="sr-only">Not: </span><s>{x}</s></li>)}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
