import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireCms, fmtDate, timeAgo, isUuid, type CmsEvent, type CmsUser } from "@/lib/cms";
import { CMS_PLANS, planLabel } from "@/lib/cms-words";
import { AvatarImg } from "@/components/hub-client";
import { ConfirmSubmit } from "@/components/cms/client";
import { ActivityList, liveNamesFor, peopleFor } from "@/components/cms/activity";
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card, Empty, Facts, INPUT, PLAN_TONE, SELECT } from "@/components/cms/ui";
import { cmsBulkMembers, cmsDeleteMember, cmsRemoveAvatar, cmsSendSetupEmail, cmsSetMemberStatus, cmsSuspendMembers, cmsUpdateMember } from "@/app/cms/actions";
import { SuspendOne } from "@/components/cms/members-client";
import { SaveBar, TypedDelete } from "@/components/cms/editor-kit";
import { NewSetupLink } from "@/components/cms/import-client";
import { MergePicker } from "@/components/cms/merge-kit";

export const metadata = { title: "Member" };

export default async function CmsMember({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { supabase, profile: me, role } = await requireCms("members");
  const admin = role === "admin"; // CMS Phase 6a: Moderators see the member and can suspend; editing and deleting are for admins

  const [{ data: rows }, { data: posts }, { data: groups }, { data: companies }, { data: reportsAbout }, { data: conns }, { data: convs }, { data: ev }, { data: bio }] =
    await Promise.all([
      supabase.rpc("cms_users", { p_id: id, p_limit: 1 }),
      supabase.from("posts").select("id, body, kind, created_at, pinned_at").eq("author_id", id).order("created_at", { ascending: false }).limit(8),
      supabase.from("group_members").select("role, created_at, group:groups(id, name)").eq("user_id", id),
      supabase.from("companies").select("id, name, category, slug").eq("owner_id", id),
      supabase.from("reports").select("id, reason, status, created_at").eq("profile_id", id).order("created_at", { ascending: false }),
      supabase.from("connections").select("status").or(`requester_id.eq.${id},addressee_id.eq.${id}`),
      supabase.rpc("cms_conversations", { p_member: id, p_limit: 200 }),
      supabase.from("cms_events").select("*").or(`actor_id.eq.${id},entity_id.eq.${id}`).order("at", { ascending: false }).limit(20),
      supabase.from("profiles").select("bio, website, suspend_reason, suspend_note, suspended_at, suspended_by").eq("id", id).maybeSingle(),
    ]);
  const m = ((rows ?? []) as CmsUser[])[0];
  if (!m) notFound();
  // owners added by a bulk import: their one-time set-up link (admins only; the function refuses everyone else)
  const { data: setupRows } = await supabase.rpc("cms_setup_status", { p_users: [id] });
  const setup = ((setupRows ?? []) as { state: "waiting" | "expired" | "done"; expires_at: string }[])[0];
  const events = (ev ?? []) as CmsEvent[];
  const [people, names] = await Promise.all([peopleFor(supabase, events), liveNamesFor(supabase, events)]);
  const accepted = (conns ?? []).filter((c) => c.status === "accepted").length;
  const pending = (conns ?? []).length - accepted;
  const self = m.id === me.id;
  const hub = process.env.NEXT_PUBLIC_SITE_URL || "";
  // Dec 9 (SK): who suspended them, when and why
  const sus = bio as { suspend_reason: string | null; suspend_note: string | null; suspended_at: string | null; suspended_by: string | null } | null;
  const { data: byRow } = sus?.suspended_by ? await supabase.from("profiles").select("full_name").eq("id", sus.suspended_by).maybeSingle() : { data: null };

  return (
    <>
      <Link href="/cms/members" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900">
        <ArrowLeft className="h-3.5 w-3.5" /> All members
      </Link>

      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-5">
        <AvatarImg person={m} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">{m.full_name || "Member"}</h1>
          <p className="text-[0.875rem] text-zinc-600">{m.headline || "No headline"}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={PLAN_TONE[m.member_type]}>{planLabel(m.member_type)}</Badge>
            {m.status === "suspended" ? <Badge tone="rose">Suspended</Badge> : <Badge tone="green">Active</Badge>}
            {m.role !== "member" && <Badge tone="violet">{m.role === "admin" ? "Admin" : m.role === "moderator" ? "Moderator" : "Editor"}</Badge>}
            {!m.email_confirmed_at && <Badge tone="amber">Email not confirmed</Badge>}
            {!m.last_sign_in_at && <Badge tone="amber">Never signed in</Badge>}
            {m.is_sample && <Badge tone="blue">Demo</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`${hub}/members/${m.id}`} target="_blank" rel="noreferrer" className={BTN_OUTLINE}>
            <ExternalLink className="h-3.5 w-3.5" /> View on hub
          </a>
          {/* Dec 9 (SK): a set-up email for anyone who hasn't signed in; imported owners keep their own link below */}
          {!m.last_sign_in_at && !setup && (
            <form action={cmsSendSetupEmail.bind(null, m.id)}>
              <ConfirmSubmit className={BTN_PRIMARY} confirm={`Send a set-up link to ${m.email}? They get an email to choose a password and sign in.`}>
                Send set-up link
              </ConfirmSubmit>
            </form>
          )}
          {!self && m.role !== "admin" && (
            <form action={cmsBulkMembers}>
              <input type="hidden" name="ids" value={m.id} />
              <ConfirmSubmit
                className={BTN_OUTLINE}
                name="act"
                value={m.is_sample ? "undemo" : "demo"}
                confirm={m.is_sample ? `Mark ${m.full_name || "this account"} as a real member?` : `Mark ${m.full_name || "this account"} as demo? They leave the member counts, and hide from the site when demo accounts are switched off.`}
              >
                {m.is_sample ? "Mark as real" : "Mark as demo"}
              </ConfirmSubmit>
            </form>
          )}
          {!self &&
            (m.status === "suspended" ? (
              <form action={cmsSetMemberStatus.bind(null, m.id, "active")}>
                <ConfirmSubmit className={BTN_OUTLINE} confirm={`Reactivate ${m.full_name || "this member"}? They can post, comment and message again.`}>
                  Reactivate
                </ConfirmSubmit>
              </form>
            ) : (
              m.role === "member" && <SuspendOne id={m.id} name={m.full_name} action={cmsSuspendMembers} />
            ))}
        </div>
        {m.status === "suspended" && (
          <div className="basis-full rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.8438rem] text-rose-900">
            <b>Suspended{sus?.suspended_at ? ` ${fmtDate(sus.suspended_at)}` : ""}{byRow?.full_name ? ` by ${byRow.full_name}` : ""}</b>
            {sus?.suspend_reason ? ` · ${sus.suspend_reason}` : ""}
            {sus?.suspend_note ? <span className="block pt-1 text-rose-800">The member sees: “{sus.suspend_note}”</span> : !sus?.suspend_reason && <span> · No reason recorded.</span>}
          </div>
        )}
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_23.75rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {admin && <Card title="Edit profile">
            <form action={cmsUpdateMember.bind(null, m.id)} className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">
                Full name
                <input name="full_name" defaultValue={m.full_name} maxLength={80} className={INPUT} />
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">
                City / location
                <input name="location" defaultValue={m.location} maxLength={80} className={INPUT} />
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700 sm:col-span-2">
                Headline
                <input name="headline" defaultValue={m.headline} maxLength={160} className={INPUT} />
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700 sm:col-span-2">
                Website
                <input name="website" defaultValue={bio?.website ?? ""} maxLength={200} className={INPUT} />
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700 sm:col-span-2">
                About
                <textarea name="bio" defaultValue={bio?.bio ?? ""} maxLength={2000} rows={4} className={`${INPUT} h-auto py-2`} />
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">
                Plan
                <select name="member_type" defaultValue={m.member_type === "elite" ? "plus" : m.member_type} className={SELECT}>
                  {Object.entries(CMS_PLANS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-[0.8438rem] font-medium text-zinc-700">
                Role
                <select name="role" defaultValue={m.role} disabled={self} className={`${SELECT} disabled:opacity-50`}>
                  <option value="member">Member</option>
                  <option value="admin">Admin (CMS access)</option>
                </select>
              </label>
              {self && <p className="text-[0.8125rem] text-zinc-500 sm:col-span-2">You cannot change your own role.</p>}
              <div className="sm:col-span-2"><SaveBar /></div>
            </form>
          </Card>}

          <Card
            flush
            title={`Posts (${m.posts})`}
            actions={<Link href={`/cms/posts?author=${m.id}`} className="text-[0.8438rem] font-semibold text-blue-600 hover:underline">All posts</Link>}
          >
            {(posts ?? []).length === 0 ? (
              <Empty>No posts yet.</Empty>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {(posts ?? []).map((p) => (
                  <li key={p.id} className="flex items-start gap-3 px-4 py-3 text-[0.875rem]">
                    <Link href={`/cms/posts/${p.id}`} className="min-w-0 flex-1 text-zinc-900 hover:underline">
                      <span className="line-clamp-2">{p.body}</span>
                    </Link>
                    <Badge>{p.kind}</Badge>
                    {p.pinned_at && <Badge tone="blue">Pinned</Badge>}
                    <span className="whitespace-nowrap text-[0.8125rem] text-zinc-500">{fmtDate(p.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card flush title="Recent activity" actions={<Link href={`/cms/audit?admin=${m.id}`} className="text-[0.8125rem] font-medium text-zinc-500 hover:text-zinc-900">Their team actions in the Audit log</Link>}>
            <ActivityList events={events} people={people} names={names} compact />
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card title="Account">
            <Facts
              rows={[
                ["Email", <a key="e" href={`mailto:${m.email}`} className="text-blue-600 hover:underline">{m.email}</a>],
                ["Signs in with", <span key="p" className="capitalize">{m.provider}</span>],
                ["Email confirmed", m.email_confirmed_at ? fmtDate(m.email_confirmed_at, true) : "Not yet"],
                ["Joined", fmtDate(m.created_at, true)],
                ["Last sign-in", m.last_sign_in_at ? `${timeAgo(m.last_sign_in_at)} (${fmtDate(m.last_sign_in_at, true)})` : "Never"],
                ["Member id", <code key="i" className="text-[0.7812rem] text-zinc-500">{m.id}</code>],
              ]}
            />
          </Card>

          {setup && (
            <Card title="Set-up link">
              <Facts
                rows={[
                  ["Status", setup.state === "done" ? <Badge key="s" tone="green">Set up</Badge> : setup.state === "expired" ? <Badge key="s" tone="rose">Expired</Badge> : <Badge key="s" tone="amber">Waiting (expires {fmtDate(setup.expires_at)})</Badge>],
                ]}
              />
              {setup.state !== "done" && !m.last_sign_in_at && <div className="mt-3"><NewSetupLink userId={m.id} name={m.full_name} /></div>}
            </Card>
          )}

          <Card title="Network">
            <Facts
              rows={[
                ["Connections", <Link key="c" href={`/cms/connections?member=${m.id}`} className="text-blue-600 hover:underline">{accepted} accepted, {pending} pending</Link>],
                ["Conversations", <Link key="m" href={`/cms/messages?member=${m.id}`} className="text-blue-600 hover:underline">{(convs ?? []).length}</Link>],
                [
                  "Groups",
                  (groups ?? []).length ? (
                    <span key="g" className="flex flex-wrap gap-1">
                      {(groups ?? []).map((g) => {
                        const grp = g.group as unknown as { id: string; name: string } | null;
                        return grp ? (
                          <Link key={grp.id} href={`/cms/groups/${grp.id}`} className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[0.8125rem] hover:bg-zinc-200">
                            {grp.name}{g.role === "admin" ? " (admin)" : ""}
                          </Link>
                        ) : null;
                      })}
                    </span>
                  ) : (
                    "None"
                  ),
                ],
                [
                  "Businesses",
                  (companies ?? []).length ? (
                    <span key="b" className="flex flex-col">
                      {(companies ?? []).map((c) => (
                        <Link key={c.id} href={`/cms/businesses?q=${encodeURIComponent(c.name)}`} className="text-blue-600 hover:underline">{c.name}</Link>
                      ))}
                    </span>
                  ) : (
                    "None"
                  ),
                ],
                ["Reported", (reportsAbout ?? []).length ? <Link key="r" href="/cms/reports?status=all" className="text-rose-600 hover:underline">{(reportsAbout ?? []).length} {(reportsAbout ?? []).length === 1 ? "time" : "times"}</Link> : "Never"],
              ]}
            />
          </Card>

          {admin && !self && <Card title="Merge with another account">
            <p className="mb-2 text-[0.8438rem] text-zinc-600">Same person, two sign-ups? Find the other account to compare them side by side. Nothing changes until you confirm.</p>
            <MergePicker kind="member" from={m.id} placeholder="Search members by name" />
          </Card>}

          {admin && <Card title="Danger zone">
            <div className="flex flex-col gap-2">
              {m.avatar_url && (
                <form action={cmsRemoveAvatar.bind(null, m.id)}>
                  <ConfirmSubmit className={BTN_OUTLINE} confirm="Remove this member's profile photo?">Remove profile photo</ConfirmSubmit>
                </form>
              )}
              {self ? (
                <p className="text-[0.8438rem] text-zinc-500">This is your own account.</p>
              ) : m.role === "admin" ? (
                <p className="text-[0.8438rem] text-zinc-500">Change their role to Member before deleting this account.</p>
              ) : (
                <TypedDelete action={cmsDeleteMember.bind(null, m.id)} name={m.email} what="member's email" button="Delete account permanently" />
              )}
            </div>
          </Card>}
        </div>
      </div>
    </>
  );
}
