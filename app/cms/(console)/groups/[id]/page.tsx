import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { requireCms, fmtDate, isUuid } from "@/lib/cms";
import type { GroupRow } from "@/lib/cms-groups";
import { ConfirmSubmit } from "@/components/cms/client";
import { Badge, BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, Card, Empty, Person, SELECT, TABLE, TD, TH, TH_ACT, TD_ACT, TR } from "@/components/cms/ui";
import { cmsArchiveGroup, cmsCancelInvite, cmsDeleteGroup, cmsRemoveFromGroup } from "@/app/cms/actions";
import { cmsCancelEmailInvite, cmsDecideJoin, cmsResendEmailInvite, cmsSetGroupMemberRole, cmsTransferGroup } from "@/app/cms/group-actions";
import { TypedDelete } from "@/components/cms/editor-kit";
import { AddGroupMember, GroupDetails, GroupPostsMove, InviteByEmail, type GroupPost } from "@/components/cms/group-editor";

export const metadata = { title: "Group" };
type Who = { id: string; full_name: string; avatar_url: string | null; headline?: string | null };

const TABS = [["details", "Details"], ["members", "Members"], ["posts", "Posts"], ["owner", "Owner and status"]] as const;
type Tab = (typeof TABS)[number][0];

/** CMS Phase 6c (Dec 9, SK): one group, with Details, Members, Posts, and Owner and status tabs. */
export default async function CmsGroup({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const raw = (await searchParams).tab;
  const tab: Tab = TABS.some(([k]) => k === raw) ? (raw as Tab) : "details";
  if (!isUuid(id)) notFound();
  const { supabase, role } = await requireCms("posts");
  const [{ data: row }, { data: members }, { count: postCount }] = await Promise.all([
    supabase.from("groups").select("id, name, slug, description, category, cover, cover_url, rules, join_mode, is_private, status, created_at, created_by").eq("id", id).maybeSingle(),
    supabase.from("group_members").select("role, created_at, user:profiles!group_members_user_id_fkey(id, full_name, avatar_url, headline)").eq("group_id", id).order("created_at"),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("group_id", id),
  ]);
  if (!row) notFound();
  const g = row as GroupRow & { id: string; slug: string; status: string; created_at: string; created_by: string | null; description: string | null; rules: string | null };
  const people = ((members ?? []) as unknown as { role: string; created_at: string; user: Who | null }[]).filter((m) => m.user);
  const owner = people.find((m) => m.user!.id === g.created_by)?.user ?? null;
  const hub = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const statusTone = g.status === "active" ? "green" : g.status === "archived" ? "zinc" : "amber";
  const tabHref = (t: Tab) => `/cms/groups/${g.id}${t === "details" ? "" : `?tab=${t}`}`;

  return (
    <>
      <Link href="/cms/groups" className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900">
        <ArrowLeft className="h-3.5 w-3.5" /> All groups
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">{g.name}</h1>
            <Badge tone={statusTone}>{g.status[0].toUpperCase() + g.status.slice(1)}</Badge>
            {g.is_private && <Badge>Private</Badge>}
          </div>
          <p className="text-[0.875rem] text-zinc-500">
            {g.category} · {people.length} {people.length === 1 ? "member" : "members"} · {postCount ?? 0} {postCount === 1 ? "post" : "posts"}{owner ? ` · Owner: ${owner.full_name}` : ""}
          </p>
        </div>
        <a href={`${hub}/groups/${g.slug}`} target="_blank" rel="noreferrer" className={BTN_OUTLINE}><ExternalLink className="h-3.5 w-3.5" /> View on hub</a>
      </div>
      <nav aria-label="Group sections" className="flex gap-1 overflow-x-auto border-b border-zinc-200">
        {TABS.map(([k, label]) => (
          <Link key={k} href={tabHref(k)} aria-current={tab === k ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[0.875rem] font-semibold ${tab === k ? "border-zinc-900 text-zinc-950" : "border-transparent text-zinc-500 hover:text-zinc-900"}`}>
            {k === "members" ? `Members (${people.length})` : k === "posts" ? `Posts (${postCount ?? 0})` : label}
          </Link>
        ))}
      </nav>

      {tab === "details" && <DetailsTab g={g} />}
      {tab === "members" && <MembersTab g={g} people={people} />}
      {tab === "posts" && <PostsTab groupId={g.id} />}
      {tab === "owner" && <OwnerTab g={g} people={people} owner={owner} isAdmin={role === "admin"} />}
    </>
  );
}

async function DetailsTab({ g }: { g: GroupRow & { id: string; description: string | null; rules: string | null } }) {
  const { supabase } = await requireCms("posts");
  const { data: s } = await supabase.from("group_settings").select("types").maybeSingle();
  const types = (s as { types: string[] } | null)?.types ?? [];
  const start: GroupRow = {
    name: g.name, category: g.category, description: g.description ?? "", rules: g.rules ?? "",
    cover: g.cover, cover_url: g.cover_url ?? "", join_mode: g.join_mode, is_private: g.is_private,
  };
  return <GroupDetails groupId={g.id} start={start} types={types} />;
}

async function MembersTab({ g, people }: { g: { id: string; name: string; status: string; created_by: string | null }; people: { role: string; created_at: string; user: Who | null }[] }) {
  const { supabase } = await requireCms("posts");
  const [{ data: requests }, { data: invites }, { data: emailInvites }] = await Promise.all([
    supabase.from("group_join_requests").select("message, created_at, user:profiles!group_join_requests_user_id_fkey(id, full_name, avatar_url, headline)").eq("group_id", g.id).eq("status", "pending").order("created_at"),
    supabase.from("group_invites").select("created_at, user:profiles!group_invites_user_id_fkey(id, full_name, avatar_url)").eq("group_id", g.id),
    supabase.from("group_email_invites").select("id, email, sent_at").eq("group_id", g.id).order("created_at"),
  ]);
  const reqs = ((requests ?? []) as unknown as { message: string; created_at: string; user: Who | null }[]).filter((r) => r.user);
  const ins = ((invites ?? []) as unknown as { created_at: string; user: Who | null }[]).filter((r) => r.user);
  const mails = (emailInvites ?? []) as { id: string; email: string; sent_at: string }[];

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
      <div className="flex min-w-0 flex-col gap-5">
        {reqs.length > 0 && (
          <Card flush title={`Asking to join (${reqs.length})`}>
            <ul className="divide-y divide-zinc-100">
              {reqs.map((r) => (
                <li key={r.user!.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[0.875rem]">
                  <div className="min-w-0 flex-1"><Person person={r.user} sub={r.message ? `“${r.message}” · ${fmtDate(r.created_at)}` : fmtDate(r.created_at)} size={28} /></div>
                  <form action={cmsDecideJoin.bind(null, g.id, r.user!.id, false)}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`}>Decline</ConfirmSubmit></form>
                  <form action={cmsDecideJoin.bind(null, g.id, r.user!.id, true)}><ConfirmSubmit className={`${BTN_PRIMARY} h-8 px-2.5`}>Let in</ConfirmSubmit></form>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card flush title={`Members (${people.length})`}>
          {people.length === 0 ? <Empty>No members yet. Add someone on the right.</Empty> : (
            <table className={TABLE}>
              <thead><tr><th className={TH}>Member</th><th className={TH}>Joined</th><th className={TH}>Role</th><th className={TH_ACT}>Actions</th></tr></thead>
              <tbody>
                {people.map((m) => {
                  const u = m.user!;
                  const isOwner = u.id === g.created_by;
                  return (
                    <tr key={u.id} className={TR}>
                      <td className={`${TD} max-w-[17.5rem]`}><Person person={u} sub={u.headline ?? undefined} size={28} /></td>
                      <td className={`${TD} whitespace-nowrap text-zinc-600`}>{fmtDate(m.created_at)}</td>
                      <td className={TD}>
                        {isOwner ? <Badge tone="blue">Owner</Badge> : m.role === "admin" ? <Badge tone="violet">Group admin</Badge> : m.role === "moderator" ? <Badge tone="violet">Moderator</Badge> : <Badge>Member</Badge>}
                      </td>
                      <td className={TD_ACT}>
                        {!isOwner && m.role !== "admin" && (
                          <span className="inline-flex gap-1.5">
                            <form action={cmsSetGroupMemberRole.bind(null, g.id, u.id, m.role === "moderator" ? "member" : "moderator")}>
                              <ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`}>{m.role === "moderator" ? "Make member" : "Make moderator"}</ConfirmSubmit>
                            </form>
                            <form action={cmsRemoveFromGroup.bind(null, g.id, u.id)}>
                              <ConfirmSubmit className={`${BTN_DANGER} h-8 px-2.5`} confirm={`Remove ${u.full_name} from ${g.name}?`}>Remove</ConfirmSubmit>
                            </form>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        {(ins.length > 0 || mails.length > 0) && (
          <Card flush title={`Invited (${ins.length + mails.length})`}>
            <ul className="divide-y divide-zinc-100">
              {ins.map((i) => (
                <li key={i.user!.id} className="flex items-center gap-3 px-4 py-2.5 text-[0.875rem]">
                  <div className="min-w-0 flex-1"><Person person={i.user} sub={`Invited in SMB Circle · ${fmtDate(i.created_at)}`} size={28} /></div>
                  <form action={cmsCancelInvite.bind(null, g.id, i.user!.id)}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`}>Cancel</ConfirmSubmit></form>
                </li>
              ))}
              {mails.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[0.875rem]">
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-zinc-900">{m.email}</b>
                    <span className="block text-[0.8125rem] text-zinc-500">Not on SMB Circle yet · emailed {fmtDate(m.sent_at)}</span>
                  </div>
                  <form action={cmsResendEmailInvite.bind(null, g.id, m.id)}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`}>Send again</ConfirmSubmit></form>
                  <form action={cmsCancelEmailInvite.bind(null, g.id, m.id)}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`} confirm={`Cancel the invitation to ${m.email}? If they sign up later, they won’t be added to the group.`}>Cancel</ConfirmSubmit></form>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <div className="flex flex-col gap-5">
        <AddGroupMember groupId={g.id} />
        <InviteByEmail groupId={g.id} active={g.status === "active"} />
      </div>
    </div>
  );
}

async function PostsTab({ groupId }: { groupId: string }) {
  const { supabase } = await requireCms("posts");
  const [{ data: posts }, { data: groups }] = await Promise.all([
    supabase.from("posts").select("id, title, body, created_at, hidden_at, author:profiles!posts_author_id_fkey(full_name), comments(count)").eq("group_id", groupId).order("created_at", { ascending: false }).limit(200),
    supabase.from("groups").select("id, name").eq("status", "active").neq("id", groupId).order("name").limit(500),
  ]);
  const list: GroupPost[] = ((posts ?? []) as unknown as { id: string; title: string | null; body: string | null; created_at: string; hidden_at: string | null; author: { full_name: string } | null; comments: { count: number }[] }[]).map((p) => ({
    id: p.id,
    title: (p.title?.trim() || p.body?.trim() || "Post").replace(/\s+/g, " ").slice(0, 120),
    author: p.author?.full_name ?? "Deleted member",
    when: fmtDate(p.created_at),
    comments: p.comments?.[0]?.count ?? 0,
    hidden: !!p.hidden_at,
  }));
  if (!list.length) return <Card><Empty>No posts in this group yet.</Empty></Card>;
  return (
    <>
      <GroupPostsMove posts={list} groups={(groups ?? []) as { id: string; name: string }[]} />
      {list.length === 200 && <p className="text-[0.8125rem] text-zinc-500">Showing the newest 200 posts.</p>}
    </>
  );
}

function OwnerTab({ g, people, owner, isAdmin }: { g: { id: string; name: string; status: string; created_by: string | null }; people: { role: string; user: Who | null }[]; owner: Who | null; isAdmin: boolean }) {
  const others = people.filter((m) => m.user!.id !== g.created_by);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card title="Owner">
        <div className="grid gap-3">
          {owner ? <Person person={owner} sub="Owner of the group" size={32} /> : <p className="text-[0.875rem] text-zinc-500">The owner has left the group or deleted their account.</p>}
          {isAdmin ? (
            others.length ? (
              <form action={cmsTransferGroup.bind(null, g.id)} className="grid gap-2">
                <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">Make someone else the owner
                  <select name="to" required defaultValue="" className={`${SELECT} font-normal`}>
                    <option value="" disabled>Choose a member…</option>
                    {others.map((m) => <option key={m.user!.id} value={m.user!.id}>{m.user!.full_name}{m.role === "moderator" ? " (moderator)" : m.role === "admin" ? " (group admin)" : ""}</option>)}
                  </select>
                </label>
                <p className="text-[0.8125rem] text-zinc-500">They become the owner and group admin. {owner ? `${owner.full_name} stays in the group as a moderator.` : ""} Both get a notification.</p>
                <ConfirmSubmit className={`${BTN_PRIMARY} w-fit`} confirm={`Transfer ${g.name} to the chosen member? ${owner ? `${owner.full_name} will no longer own it.` : ""}`}>Transfer ownership</ConfirmSubmit>
              </form>
            ) : <p className="text-[0.875rem] text-zinc-500">Add another member first; only a member of the group can become its owner.</p>
          ) : <p className="text-[0.8125rem] text-zinc-500">Only an admin can transfer a group.</p>}
        </div>
      </Card>
      <Card title="Danger zone">
        <div className="grid gap-4">
          <div className="grid gap-2">
            <p className="text-[0.8438rem] text-zinc-600">
              <b>{g.status === "archived" ? "Archived." : "Archive"}</b>{" "}
              {g.status === "archived" ? "The group and its posts stay readable, but it takes no new posts." : "keeps the group and its posts readable but closes it to new posts. You can open it again any time."}
            </p>
            <form action={cmsArchiveGroup.bind(null, g.id, g.status !== "archived")}>
              <ConfirmSubmit className={BTN_OUTLINE} confirm={g.status === "archived" ? undefined : `Archive ${g.name}? Members can still read it, but nobody can post in it.`}>
                {g.status === "archived" ? "Open the group again" : "Archive group"}
              </ConfirmSubmit>
            </form>
          </div>
          {isAdmin && <div className="grid gap-2 border-t border-zinc-100 pt-4">
            <p className="text-[0.8438rem] text-zinc-600"><b>Delete</b> removes the group, all its posts and memberships for good. This cannot be undone.</p>
            <TypedDelete action={cmsDeleteGroup.bind(null, g.id)} name={g.name} what="group name" button="Delete group" />
          </div>}
        </div>
      </Card>
    </div>
  );
}
