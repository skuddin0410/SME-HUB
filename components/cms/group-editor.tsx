"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { cmsAddGroupMember, cmsFindPeople, cmsInviteByEmail, cmsMoveGroupPosts, cmsSaveGroup, type GroupFormState, type InviteState } from "@/app/cms/group-actions";
import type { GroupRow } from "@/lib/cms-groups";
import { GROUP_COVERS } from "@/lib/groups";
import { useImageUpload } from "@/lib/upload";
import { GroupCover } from "@/components/group-client";
import { SaveBar } from "@/components/cms/editor-kit";
import { confirmThenSubmit } from "@/components/cms/confirm";
import { BTN_OUTLINE, BTN_PRIMARY, Card, INPUT, SELECT } from "@/components/cms/ui";

const LABEL = "grid gap-1 text-[0.8125rem] font-semibold text-zinc-700";
const NOTE = "text-[0.8125rem] font-normal text-zinc-500";

function Err({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} className="text-[0.8125rem] font-normal text-rose-700">{text}</p> : null;
}

const JOIN = [
  { value: "open", title: "Open", sub: "Anyone can join" },
  { value: "request", title: "By request", sub: "A moderator says yes" },
  { value: "invite", title: "By invitation", sub: "Only people invited" },
] as const;

/** CMS Phase 6c (Dec 9, SK): the group's Details tab. One form, one Save bar. */
export function GroupDetails({ groupId, start, types }: { groupId: string; start: GroupRow; types: string[] }) {
  const [state, action, pending] = useActionState<GroupFormState, FormData>(cmsSaveGroup.bind(null, groupId), {});
  const [v, setV] = useState(start);
  const set = <K extends keyof GroupRow>(k: K, val: GroupRow[K]) => setV((x) => ({ ...x, [k]: val }));
  const f = state.fields ?? {};
  const inv = (k: string) => (f[k] ? { "aria-invalid": true as const, "aria-describedby": `gr-${k}-e` } : {});
  const photo = useImageUpload("cover", start.cover_url || null);
  const [photoGone, setPhotoGone] = useState(false);
  const coverUrl = photo.url || (photoGone ? "" : start.cover_url);
  const showPhoto = !!photo.preview && !photoGone;
  const also = useMemo(() => {
    const a: string[] = [];
    if (coverUrl !== start.cover_url) a.push("Cover photo");
    if (v.cover !== start.cover) a.push("Cover picture");
    if (v.join_mode !== start.join_mode) a.push("How people join");
    return a;
  }, [coverUrl, v.cover, v.join_mode, start]);
  const typeList = types.includes(v.category) ? types : [v.category, ...types];

  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); action(fd); }} className="grid gap-4">
      <input type="hidden" name="cover_url" value={coverUrl} />
      <input type="hidden" name="cover" value={v.cover} />
      <input type="hidden" name="join_mode" value={v.join_mode} />
      {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid gap-4">
          <Card title="About">
            <div className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={LABEL}>Name
                  <input name="name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={80} required className={`${INPUT} font-normal`} {...inv("name")} />
                  <Err id="gr-name-e" text={f.name} />
                </label>
                <label className={LABEL}>Type
                  <select name="category" value={v.category} onChange={(e) => set("category", e.target.value)} className={`${SELECT} font-normal`} {...inv("category")}>
                    {typeList.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <Err id="gr-category-e" text={f.category} />
                </label>
              </div>
              <label className={LABEL}>Description
                <textarea name="description" value={v.description} onChange={(e) => set("description", e.target.value)} rows={4} maxLength={600} className={`${INPUT} h-auto py-2 font-normal`} {...inv("description")} />
                <Err id="gr-description-e" text={f.description} />
              </label>
            </div>
          </Card>
          <Card title="Group rules">
            <label className={LABEL}><span className="sr-only">Group rules</span>
              <textarea name="rules" value={v.rules} onChange={(e) => set("rules", e.target.value)} rows={6} maxLength={2000} className={`${INPUT} h-auto py-2 font-normal`} {...inv("rules")} />
              <span className={NOTE}>Shown on the group page and to anyone who asks to join. {v.rules.length}/2,000</span>
              <Err id="gr-rules-e" text={f.rules} />
            </label>
          </Card>
        </div>
        <div className="grid gap-4">
          <Card title="Cover">
            <div className="grid gap-2">
              <div className="relative h-28 overflow-hidden rounded-xl border border-zinc-200">
                {showPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo.preview!} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <GroupCover cover={v.cover} className="h-full" />
                )}
                <span className="absolute bottom-2 left-3 font-jakarta text-[1rem] font-extrabold text-white drop-shadow">{v.name || "Group name"}</span>
                {photo.busy && <span className="absolute inset-x-0 top-0 bg-black/60 px-3 py-1 text-[0.8125rem] text-white">Uploading…</span>}
              </div>
              <div role="radiogroup" aria-label="Cover picture" className="flex flex-wrap gap-1.5">
                {GROUP_COVERS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={!showPhoto && v.cover === c} aria-label={`Picture: ${c}`}
                    onClick={() => { set("cover", c); if (showPhoto) { photo.clear(); setPhotoGone(true); } }}
                    className={`h-9 w-14 overflow-hidden rounded-md ${!showPhoto && v.cover === c ? "ring-2 ring-blue-600 ring-offset-2" : "opacity-80 hover:opacity-100"}`}>
                    <GroupCover cover={c} className="h-full" />
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${BTN_OUTLINE} cursor-pointer`}>
                  {showPhoto ? "Change photo" : "Upload a photo"}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { setPhotoGone(false); void photo.pick(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {showPhoto && <button type="button" className={BTN_OUTLINE} onClick={() => { photo.clear(); setPhotoGone(true); }}>Use a picture instead</button>}
              </div>
              <p className={NOTE}>Pick one of the pictures, or upload your own (wide works best, 1600 × 500).</p>
              <Err id="gr-cover_url-e" text={photo.error ?? f.cover_url} />
            </div>
          </Card>
          <Card title="How people join">
            <div className="grid gap-3">
              <div role="radiogroup" aria-label="How people join" className="grid gap-2 sm:grid-cols-3">
                {JOIN.map((j) => {
                  const off = v.is_private && j.value === "open";
                  const on = v.join_mode === j.value;
                  return (
                    <button key={j.value} type="button" role="radio" aria-checked={on} disabled={off} onClick={() => set("join_mode", j.value)}
                      className={`rounded-xl border px-3 py-2.5 text-left text-[0.8125rem] disabled:opacity-40 ${on ? "border-blue-600 bg-blue-50 text-blue-950" : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50"}`}>
                      <b className="block text-[0.875rem] text-zinc-900">{j.title}</b>{j.sub}
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 text-[0.875rem] text-zinc-700">
                <input type="checkbox" name="is_private" checked={v.is_private} className="h-4 w-4 rounded border-zinc-300"
                  onChange={(e) => setV((x) => ({ ...x, is_private: e.target.checked, join_mode: e.target.checked && x.join_mode === "open" ? "request" : x.join_mode }))} />
                <Lock className="h-3.5 w-3.5 text-zinc-500" /> Private: only members see posts
              </label>
              <Err id="gr-join_mode-e" text={f.join_mode} />
            </div>
          </Card>
        </div>
      </div>
      <SaveBar pending={pending || photo.busy} also={also} />
    </form>
  );
}

/** Members tab, right side: add someone by name straight away. */
export function AddGroupMember({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [found, setFound] = useState<{ id: string; full_name: string; headline: string }[]>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => start(async () => setFound(await cmsFindPeople(term))), 250);
    return () => clearTimeout(t);
  }, [q]);
  const add = (id: string) => start(async () => {
    const r = await cmsAddGroupMember(groupId, id);
    setMsg(r);
    if (!r.error) { setQ(""); setFound([]); router.refresh(); }
  });
  return (
    <Card title="Add a member">
      <div className="grid gap-2">
        <input value={q} onChange={(e) => { setQ(e.target.value); setMsg({}); }} placeholder="Search members by name" aria-label="Search members to add" className={INPUT} />
        {found.length > 0 && (
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
            {found.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-[0.875rem]">
                <span className="min-w-0 flex-1"><b className="block truncate">{p.full_name}</b><span className="block truncate text-[0.8125rem] text-zinc-500">{p.headline}</span></span>
                <button type="button" disabled={pending} onClick={() => add(p.id)} className={`${BTN_OUTLINE} h-8 px-2.5`}>Add</button>
              </li>
            ))}
          </ul>
        )}
        {msg.error && <p role="alert" className="text-[0.8125rem] text-rose-700">{msg.error}</p>}
        {msg.ok && <p role="status" className="text-[0.8125rem] text-emerald-700">{msg.ok}</p>}
        <p className={NOTE}>They join straight away and get a notification.</p>
      </div>
    </Card>
  );
}

/** Members tab, right side: invitations by email, for members and for people not on SMB Circle yet. */
export function InviteByEmail({ groupId, active }: { groupId: string; active: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<InviteState, FormData>(cmsInviteByEmail.bind(null, groupId), {});
  const [emails, setEmails] = useState("");
  useEffect(() => { if (state.ok) { setEmails(""); router.refresh(); } }, [state, router]);
  return (
    <Card title="Invite by email">
      <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); action(fd); }} className="grid gap-2">
        <textarea name="emails" value={emails} onChange={(e) => setEmails(e.target.value)} rows={3} placeholder="owner@shop.ca, name@company.ca" aria-label="Email addresses" disabled={!active} className={`${INPUT} h-auto py-2`} />
        <p className={NOTE}>Members get an invitation in SMB Circle. Anyone else gets an email to join SMB Circle and is added to the group when they sign up with that email.</p>
        {!active && <p className="text-[0.8125rem] text-amber-700">Only an active group takes invitations.</p>}
        {state.error && <p role="alert" className="text-[0.8125rem] text-rose-700">{state.error}</p>}
        {state.ok && <p role="status" className="text-[0.8125rem] text-emerald-700">{state.ok}</p>}
        <button type="submit" disabled={pending || !active || !emails.trim()} className={`${BTN_PRIMARY} w-fit`}>{pending ? "Sending…" : "Send invitations"}</button>
      </form>
    </Card>
  );
}

export type GroupPost = { id: string; title: string; author: string; when: string; comments: number; hidden: boolean };

/** Posts tab: tick posts and move them to another group. */
export function GroupPostsMove({ posts, groups }: { posts: GroupPost[]; groups: { id: string; name: string }[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [to, setTo] = useState("");
  const all = posts.length > 0 && picked.length === posts.length;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const target = groups.find((g) => g.id === to)?.name;
  return (
    <form action={cmsMoveGroupPosts} className="grid gap-3">
      {picked.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
      <div className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 ${picked.length ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-500"}`}>
        <span className="text-[0.875rem] font-semibold">{picked.length ? `${picked.length} selected` : "Tick posts to move them"}</span>
        <span className="flex-1" />
        <label className="sr-only" htmlFor="move-to">Move to the group</label>
        <select id="move-to" name="to" value={to} onChange={(e) => setTo(e.target.value)} disabled={!picked.length} className={`${SELECT} text-zinc-900`}>
          <option value="">Move to another group…</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <button type="submit" disabled={!picked.length || !to} className={`${BTN_OUTLINE} !text-zinc-900`}
          onClick={(e) => confirmThenSubmit(e, `Move ${picked.length} ${picked.length === 1 ? "post" : "posts"} to ${target}? Their comments and likes move with them, and the authors get a notification.`)}>
          Move posts
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-[0.875rem]">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[0.75rem] uppercase tracking-wider text-zinc-500">
              <th className="w-10 px-4 py-2.5"><input type="checkbox" aria-label="Select all posts" checked={all} onChange={() => setPicked(all ? [] : posts.map((p) => p.id))} className="h-4 w-4 rounded border-zinc-300" /></th>
              <th className="px-4 py-2.5 font-semibold">Post</th><th className="px-4 py-2.5 font-semibold">By</th><th className="px-4 py-2.5 font-semibold">Posted</th><th className="px-4 py-2.5 font-semibold">Comments</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.id} className={`border-b border-zinc-100 ${picked.includes(p.id) ? "bg-blue-50/60" : "hover:bg-zinc-50/70"}`}>
                <td className="px-4 py-3"><input type="checkbox" aria-label={`Select: ${p.title}`} checked={picked.includes(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 rounded border-zinc-300" /></td>
                <td className="max-w-[26rem] px-4 py-3"><a href={`/cms/posts/${p.id}`} className="line-clamp-1 font-medium text-zinc-900 hover:underline">{p.title}</a>{p.hidden && <span className="ml-2 text-[0.75rem] text-amber-700">Hidden</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-zinc-600">{p.author}</td>
                <td className="whitespace-nowrap px-4 py-3 text-zinc-600">{p.when}</td>
                <td className="px-4 py-3 text-zinc-600">{p.comments}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </form>
  );
}
