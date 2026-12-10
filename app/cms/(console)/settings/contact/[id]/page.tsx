import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireCms, isUuid, fmtDate } from "@/lib/cms";
import { topicInbox, topicLabel } from "@/lib/contact";
import { waited } from "@/lib/cms-inbox-team";
import { teamPeople } from "@/lib/cms-team";
import { cmsContactHandled } from "@/app/cms/inbox-actions";
import { AssignPicker } from "@/components/cms/assign-picker";
import { ContactReply, type SavedReply } from "@/components/cms/contact-reply";
import { ConfirmSubmit } from "@/components/cms/client";
import { Badge, BTN_OUTLINE, Card } from "@/components/cms/ui";

export const metadata = { title: "Contact message" };

type Msg = { id: string; name: string; email: string; business: string; topic: string; message: string; created_at: string; handled_at: string | null; assigned_to: string | null; team_note: string; user_id: string | null };
type Ev = { id: string; kind: "assign" | "note" | "reply" | "handled" | "reopened"; body: string; created_at: string; actor: { full_name: string | null } | null };

/** CMS Phase 6b (Dec 9, SK): one contact message: reply from here (with saved replies), notes, who has it, history. */
export default async function CmsContactMessage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { supabase, userId, profile } = await requireCms("inbox");
  const [{ data }, team, { data: evs }, { data: saved }] = await Promise.all([
    supabase.from("contact_messages").select("id, name, email, business, topic, message, created_at, handled_at, assigned_to, team_note, user_id").eq("id", id).maybeSingle(),
    teamPeople(supabase),
    supabase.from("contact_events").select("id, kind, body, created_at, actor:profiles!contact_events_actor_id_fkey(full_name)").eq("message_id", id).order("created_at"),
    supabase.from("saved_replies").select("id, title, topic, body").order("uses", { ascending: false }).order("title"),
  ]);
  if (!data) notFound();
  const m = data as Msg;
  const events = (evs ?? []) as unknown as Ev[];
  const member = m.user_id ? (await supabase.from("profiles").select("id, full_name, headline, member_type, created_at").eq("id", m.user_id).maybeSingle()).data as { id: string; full_name: string; headline: string | null; member_type: string; created_at: string } | null : null;
  const replies: SavedReply[] = ((saved ?? []) as { id: string; title: string; topic: string; body: string }[]).map((r) => ({ ...r, topicLabel: r.topic ? topicLabel(r.topic) : "" }));
  const line = (e: Ev) => {
    const who = e.actor?.full_name ?? "Someone on the team";
    if (e.kind === "assign") return e.body ? `${who} gave it to ${e.body}` : `${who} took it off everyone`;
    if (e.kind === "handled") return `${who} marked it as handled`;
    if (e.kind === "reopened") return `${who} opened it again`;
    if (e.kind === "note") return `${who} added a note`;
    return `${who} replied by email`;
  };

  return (
    <>
      <Link href="/cms/settings/contact" className="flex w-fit items-center gap-1 text-[0.8438rem] text-zinc-500 hover:text-zinc-900"><ChevronLeft className="h-4 w-4" /> Contact messages</Link>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-jakarta text-[1.375rem] font-extrabold tracking-tight text-zinc-950">{topicLabel(m.topic)}</h1>
            {m.handled_at ? <Badge tone="green">Handled</Badge> : <Badge tone="amber">Open · {waited(m.created_at)}</Badge>}
          </div>
          <p className="text-[0.875rem] text-zinc-500">{m.name}{m.business ? ` · ${m.business}` : ""} · {m.email} · sent to {topicInbox(m.topic)}</p>
        </div>
        <span className="flex-1" />
        <AssignPicker kind="contact" id={m.id} current={m.assigned_to} team={team} me={userId} label={m.name} />
        <form action={cmsContactHandled.bind(null, m.id, !m.handled_at)}>
          <ConfirmSubmit className={BTN_OUTLINE}>{m.handled_at ? "Open again" : "Mark as handled"}</ConfirmSubmit>
        </form>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid gap-3">
          <article className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
            <p className="mb-1 text-[0.8125rem] text-zinc-500">{m.name} wrote · {fmtDate(m.created_at, true)}</p>
            <p className="whitespace-pre-wrap text-[0.9375rem] leading-relaxed text-zinc-900">{m.message}</p>
          </article>
          {events.filter((e) => e.kind === "reply" || e.kind === "note").map((e) => (
            <article key={e.id} className={`rounded-xl border px-4 py-3 ${e.kind === "note" ? "border-amber-200 bg-amber-50" : "border-zinc-200 bg-zinc-50"}`}>
              <p className="mb-1 text-[0.8125rem] text-zinc-500">{e.kind === "note" ? "Note for the team" : "Reply sent"} · {e.actor?.full_name ?? "Team"} · {fmtDate(e.created_at, true)}</p>
              <p className="whitespace-pre-wrap text-[0.9063rem] leading-relaxed text-zinc-900">{e.body}</p>
            </article>
          ))}
          <ContactReply messageId={m.id} to={m.email} from="notifications@smbcircle.com" sender={m.name} me={profile.full_name ?? ""} topic={m.topic} replies={replies} handled={!!m.handled_at} />
          <p className="text-[0.8125rem] text-zinc-500">
            Replies go from notifications@smbcircle.com. If {m.name.split(" ")[0] || "they"} write back, it arrives at {topicInbox(m.topic)}. <Link href="/cms/settings/saved-replies" className="font-medium text-zinc-700 underline">Manage saved replies</Link>
          </p>
        </div>
        <div className="grid gap-3">
          <Card title="History">
            <ul className="grid gap-1.5 text-[0.8438rem] text-zinc-700">
              <li><span className="text-zinc-500">{fmtDate(m.created_at, true)}</span> · Message received</li>
              {m.team_note && <li><span className="text-zinc-500">Earlier</span> · Note: “{m.team_note}”</li>}
              {events.map((e) => <li key={e.id}><span className="text-zinc-500">{fmtDate(e.created_at, true)}</span> · {line(e)}</li>)}
            </ul>
          </Card>
          <Card title={member ? `About ${member.full_name.split(" ")[0]}` : "Sender"}>
            {member ? (
              <div className="grid gap-2 text-[0.8438rem] text-zinc-700">
                <p>Member since {fmtDate(member.created_at)}{member.headline ? ` · ${member.headline}` : ""}</p>
                <Link href={`/cms/members/${member.id}`} className={`${BTN_OUTLINE} w-fit`}>Open member</Link>
              </div>
            ) : <p className="text-[0.8438rem] text-zinc-500">Not signed in when they wrote, or not a member yet.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
