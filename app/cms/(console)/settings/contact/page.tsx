import Link from "next/link";
import { requireCms } from "@/lib/cms";
import { CTOPICS, topicLabel } from "@/lib/contact";
import { WHO, overdue, waited, whoOf, type Who } from "@/lib/cms-inbox-team";
import { teamPeople } from "@/lib/cms-team";
import { AssignPicker } from "@/components/cms/assign-picker";
import { Badge, Card, Empty, PageHeader, SELECT, BTN_OUTLINE, TABLE, TD, TH, TR } from "@/components/cms/ui";

export const metadata = { title: "Contact messages" };

type Row = { id: string; name: string; email: string; topic: string; message: string; created_at: string; handled_at: string | null; assigned_to: string | null };

/** CMS Phase 6b (Dec 9, SK): Contact us messages, with who has each one. Open one to reply from here. */
export default async function CmsContact({ searchParams }: { searchParams: Promise<{ who?: string; topic?: string }> }) {
  const sp = await searchParams;
  const who: Who = whoOf(sp.who);
  const topic = CTOPICS.some((t) => t[0] === sp.topic) ? sp.topic! : "";
  const { supabase, userId } = await requireCms("inbox");

  let q = supabase.from("contact_messages").select("id, name, email, topic, message, created_at, handled_at, assigned_to").order("created_at", { ascending: who === "handled" || who === "all" ? false : true }).limit(300);
  if (who === "handled") q = q.not("handled_at", "is", null);
  else if (who !== "all") q = q.is("handled_at", null);
  if (who === "mine") q = q.eq("assigned_to", userId);
  if (who === "unassigned") q = q.is("assigned_to", null);
  if (topic) q = q.eq("topic", topic);
  const open = (f?: (b: typeof q) => typeof q) => {
    let c = supabase.from("contact_messages").select("id", { count: "exact", head: true }).is("handled_at", null);
    if (topic) c = c.eq("topic", topic);
    return f ? f(c as never) : c;
  };
  const [{ data, error }, team, all, mine, none, openRows] = await Promise.all([
    q,
    teamPeople(supabase),
    open(),
    open((c) => c.eq("assigned_to", userId)),
    open((c) => c.is("assigned_to", null)),
    supabase.from("contact_messages").select("assigned_to").is("handled_at", null).not("assigned_to", "is", null).limit(2000),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  const perPerson = new Map<string, number>();
  for (const r of (openRows.data ?? []) as { assigned_to: string }[]) perPerson.set(r.assigned_to, (perPerson.get(r.assigned_to) ?? 0) + 1);
  const people = team.map((t) => ({ ...t, open: perPerson.get(t.id) ?? 0 }));
  const count: Partial<Record<Who, number | null>> = { open: all.count, mine: mine.count, unassigned: none.count };
  const href = (o: { who?: string; topic?: string }) => {
    const p = new URLSearchParams();
    const w = o.who ?? who;
    const t = o.topic ?? topic;
    if (w !== "open") p.set("who", w);
    if (t) p.set("topic", t);
    const s = p.toString();
    return `/cms/settings/contact${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader title="Contact messages" description="Messages from the Contact us page. Assign one so the team knows who has it, and reply from here."
        actions={<Link href="/cms/settings/saved-replies" className={BTN_OUTLINE}>Saved replies</Link>} />
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Show" className="inline-flex overflow-hidden rounded-lg border border-zinc-300">
          {WHO.map(([k, l]) => (
            <Link key={k} href={href({ who: k })} aria-current={who === k ? "page" : undefined}
              className={`px-3 py-1.5 text-[0.8438rem] font-semibold ${who === k ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>
              {l}{typeof count[k] === "number" ? ` (${count[k]})` : ""}
            </Link>
          ))}
        </nav>
        <span className="flex-1" />
        <form className="flex items-center gap-2">
          {who !== "open" && <input type="hidden" name="who" value={who} />}
          <select name="topic" defaultValue={topic} aria-label="Topic" className={SELECT}>
            <option value="">Any topic</option>
            {CTOPICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className={BTN_OUTLINE}>Show</button>
        </form>
      </div>
      <Card flush>
        {rows.length === 0 ? (
          <Empty>{who === "mine" ? "Nothing is assigned to you." : who === "unassigned" ? "Every open message has someone on it." : who === "handled" ? "No handled messages yet." : "No open messages. All caught up."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH}>From</th><th className={TH}>Topic</th><th className={TH}>Message</th><th className={TH}>{who === "handled" ? "Handled" : "Waiting"}</th><th className={TH}>Assigned to</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={TR}>
                    <td className={`${TD} max-w-[14rem]`}>
                      <Link href={`/cms/settings/contact/${r.id}`} className="block truncate font-semibold text-zinc-900 hover:underline">{r.name}</Link>
                      <span className="block truncate text-[0.8125rem] text-zinc-500">{r.email}</span>
                    </td>
                    <td className={`${TD} text-zinc-600`}>{topicLabel(r.topic)}</td>
                    <td className={`${TD} max-w-[22rem]`}><Link href={`/cms/settings/contact/${r.id}`} className="block truncate text-zinc-700 hover:underline">{r.message}</Link></td>
                    <td className={`${TD} whitespace-nowrap`}>
                      {r.handled_at ? <Badge tone="green">Handled</Badge> : overdue(r.created_at) ? <Badge tone="amber">{waited(r.created_at)}</Badge> : <span className="text-zinc-600">{waited(r.created_at)}</span>}
                    </td>
                    <td className={TD}><AssignPicker kind="contact" id={r.id} current={r.assigned_to} team={people} me={userId} label={r.name} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
