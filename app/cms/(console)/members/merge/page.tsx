import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { requireCms, isUuid, fmtDate, type CmsUser } from "@/lib/cms";
import { mergeLines } from "@/lib/cms-cleanup";
import { planLabel } from "@/lib/cms-words";
import { cmsMergeMembers } from "@/app/cms/cleanup-actions";
import { MergeConfirm, MergePicker } from "@/components/cms/merge-kit";
import { Badge, BTN_OUTLINE, Card } from "@/components/cms/ui";

export const metadata = { title: "Merge member accounts" };

/** CMS Phase 6d (Dec 9, SK): one person, two sign-ups. Admins only. */
export default async function MergeMembers({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const { a, b } = await searchParams;
  if (!isUuid(a)) notFound();
  const { supabase, profile: me } = await requireCms("admin");
  const load = async (id: string) => ((await supabase.rpc("cms_users", { p_id: id, p_limit: 1 })).data as CmsUser[] | null)?.[0];
  const keep = await load(a);
  if (!keep) notFound();
  const drop = isUuid(b) ? await load(b) : undefined;

  const Back = <Link href={`/cms/members/${a}`} className="inline-flex items-center gap-1 text-[0.8438rem] font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-3.5 w-3.5" /> {keep.full_name || "Member"}</Link>;
  if (!drop) {
    return (
      <>
        {Back}
        <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">Merge {keep.full_name}’s account with another</h1>
        <Card title="Find the other account"><MergePicker kind="member" from={keep.id} placeholder="Search members by name" /></Card>
      </>
    );
  }

  const [{ data: prevDrop }, { data: cos }] = await Promise.all([
    supabase.rpc("cms_merge_preview", { p_kind: "member", p_id: drop.id }),
    supabase.from("companies").select("owner_id, name").in("owner_id", [keep.id, drop.id]).neq("status", "deleted"),
  ]);
  const { lines, other } = mergeLines((prevDrop ?? {}) as Record<string, number>, "member");
  const biz = (id: string) => ((cos ?? []) as { owner_id: string; name: string }[]).filter((c) => c.owner_id === id).map((c) => c.name).join(", ") || "—";
  const blocked = drop.id === me.id ? "You can’t close your own account this way. Swap to keep yours." : keep.status !== "active" ? "The account you keep must be active. Swap them, or reactivate it first." : drop.role !== "member" ? "The account you close is on the team. Remove its team role first (Team page)." : null;

  const Side = ({ u, isKeep }: { u: CmsUser; isKeep: boolean }) => (
    <div className={`rounded-2xl border bg-white p-4 ${isKeep ? "border-2 border-blue-600 bg-blue-50/30" : "border-zinc-200"}`}>
      <Badge tone={isKeep ? "blue" : "zinc"}>{isKeep ? "Keep this account" : "Close this account"}</Badge>
      <h2 className="mt-2 font-jakarta text-[1rem] font-extrabold text-zinc-950">{u.full_name || "Member"}</h2>
      <p className="break-all text-[0.8125rem] text-zinc-500">{u.email} · joined {fmtDate(u.created_at)} · {u.last_sign_in_at ? `last signed in ${fmtDate(u.last_sign_in_at)}` : "never signed in"}</p>
      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-[0.8438rem]">
        <dt className="text-zinc-500">Plan</dt><dd>{planLabel(u.member_type)}</dd>
        <dt className="text-zinc-500">Status</dt><dd>{u.status === "active" ? "Active" : "Suspended"}</dd>
        <dt className="text-zinc-500">Connections</dt><dd>{u.connections}</dd>
        <dt className="text-zinc-500">Posts</dt><dd>{u.posts}</dd>
        <dt className="text-zinc-500">Businesses</dt><dd>{biz(u.id)}</dd>
      </dl>
    </div>
  );

  return (
    <>
      {Back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">Merge two member accounts</h1>
        <Link href={`/cms/members/merge?a=${drop.id}&b=${keep.id}`} className={BTN_OUTLINE}><ArrowLeftRight className="h-4 w-4" /> Swap: keep the other one</Link>
      </div>
      <div className="grid gap-4 md:grid-cols-2"><Side u={keep} isKeep /><Side u={drop} isKeep={false} /></div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card title="What happens">
          <ul className="list-disc space-y-1 pl-5 text-[0.875rem] text-zinc-700">
            <li>{lines.length ? `Moves to the account you keep: ${lines.join(", ")}${other ? `, and ${other} more ${other === 1 ? "item" : "items"}` : ""}.` : "The other account has nothing to move."} Anything both had, like a shared connection, stays once.</li>
            <li>The kept account’s profile, email and plan stay as they are.</li>
            <li>The other account’s settings, billing and sign-in stay with it. It’s suspended with the note “Merged into {keep.full_name}” and can’t sign in.</li>
          </ul>
          <p className="mt-2 text-[0.8125rem] text-zinc-500">This can’t be undone.</p>
        </Card>
        <Card title="Merge accounts">
          {blocked ? <p className="text-[0.875rem] text-amber-800">{blocked}</p> : <MergeConfirm action={cmsMergeMembers.bind(null, keep.id, drop.id)} button="Merge accounts" />}
        </Card>
      </div>
    </>
  );
}
