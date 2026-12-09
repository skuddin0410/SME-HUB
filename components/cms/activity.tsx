import Link from "next/link";
import { AvatarImg } from "@/components/hub-client";
import { describeEvent, eventHref, eventPerson, timeAgo, fmtDate, type CmsEvent } from "@/lib/cms-format";
import { collapseEvents, liveLine, liveRefs } from "@/lib/cms-activity";
import { Badge, Empty, type Tone } from "@/components/cms/ui";

type Who = { id: string; full_name: string; avatar_url: string | null };

const TONE: Record<string, Tone> = { insert: "green", update: "blue", delete: "rose" };

/**
 * CMS review R2: the names a Live activity list mentions (groups, members, businesses, posts), a query per kind.
 * A group that is gone keeps the name its own delete entry recorded.
 */
export async function liveNamesFor(supabase: { from: (t: string) => any }, events: CmsEvent[]): Promise<Map<string, string>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const names = new Map<string, string>();
  for (const e of events) {
    if (e.entity === "groups" && typeof e.data.name === "string" && typeof e.data.id === "string") names.set(`groups:${e.data.id}`, e.data.name);
  }
  const want: Record<string, Set<string>> = { groups: new Set(), profiles: new Set(), companies: new Set(), posts: new Set() };
  for (const e of events) for (const [k, v] of liveRefs(e)) if (!names.has(`${k}:${v}`)) want[k].add(v);
  const cols: Record<string, string> = { groups: "name", profiles: "full_name", companies: "name" };
  await Promise.all(Object.entries(want).map(async ([k, set]) => {
    if (!set.size) return;
    if (k === "posts") {
      const { data } = await supabase.from("posts").select("id, author:profiles!posts_author_id_fkey(full_name)").in("id", [...set]);
      for (const r of (data ?? []) as { id: string; author: { full_name: string } | null }[]) names.set(`posts:${r.id}`, r.author?.full_name ? `${r.author.full_name}’s post` : "a post");
      return;
    }
    const { data } = await supabase.from(k).select(`id, ${cols[k]}`).in("id", [...set]);
    for (const r of (data ?? []) as Record<string, string>[]) if (r[cols[k]]) names.set(`${k}:${r.id}`, r[cols[k]]);
  }));
  return names;
}

/** Loads the members an activity list mentions, in one query. */
export async function peopleFor(supabase: { from: (t: string) => any }, events: CmsEvent[]): Promise<Map<string, Who>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const ids = [...new Set(events.map(eventPerson).filter(Boolean) as string[])];
  if (!ids.length) return new Map();
  const { data } = await supabase.from("profiles").select("id, full_name, avatar_url").in("id", ids);
  return new Map(((data ?? []) as Who[]).map((p) => [p.id, p]));
}

export function ActivityList({ events, people, names, compact = false }: { events: CmsEvent[]; people: Map<string, Who>; names?: Map<string, string>; compact?: boolean }) {
  if (!events.length) return <Empty>Nothing has happened yet. New activity on the hub appears here as it happens.</Empty>;
  // CMS review R2: with names, rows say what changed and bursts fold into one line
  const items = names ? collapseEvents(events) : events.map((e) => ({ e, more: [] as CmsEvent[], summary: null as string | null }));
  return (
    <ul className="divide-y divide-zinc-100">
      {items.map(({ e, more, summary }) => {
        const who = people.get(eventPerson(e) ?? "");
        const href = eventHref(e);
        const line = names ? liveLine(e, names) : describeEvent(e);
        return (
          <li key={e.id} className={`flex items-start gap-3 px-4 py-2.5 ${more.length ? "bg-zinc-50/60" : ""}`}>
            {who ? <AvatarImg person={who} size={28} /> : <span className="h-7 w-7 shrink-0 rounded-full bg-zinc-100" />}
            <div className="min-w-0 flex-1 text-[0.875rem]">
              <p className={compact ? "truncate text-zinc-900" : "text-zinc-900"}>
                {who && (
                  <Link href={`/cms/members/${who.id}`} className="font-semibold hover:underline">
                    {who.full_name || "Member"}
                  </Link>
                )}
                {who ? " · " : ""}
                {href ? <Link href={href} className="hover:underline">{line}</Link> : line}
                {summary && <span className="text-zinc-600"> {summary}</span>}
              </p>
              {!names && !compact && typeof e.data.body === "string" && <p className="truncate text-[0.8125rem] text-zinc-500">“{e.data.body}”</p>}
              {more.length > 0 && !compact && (
                <details className="mt-1 text-[0.8125rem] text-zinc-600">
                  <summary className="cursor-pointer font-semibold text-zinc-700">Show all {more.length + 1}</summary>
                  <ul className="mt-1 grid gap-0.5 pl-3">
                    {[e, ...more].map((x) => <li key={x.id}>{names ? liveLine(x, names) : describeEvent(x)} · <time dateTime={x.at}>{fmtDate(x.at, true)}</time></li>)}
                  </ul>
                </details>
              )}
            </div>
            {!compact && (e.source === "cms" ? <Badge tone="violet">admin</Badge> : <Badge tone={TONE[e.action] ?? "zinc"}>{e.action === "insert" ? "created" : e.action === "update" ? "edited" : e.action === "delete" ? "deleted" : e.action}</Badge>)}
            <time dateTime={e.at} title={fmtDate(e.at, true)} className="w-16 shrink-0 text-right text-[0.7812rem] tabular-nums text-zinc-500">
              {timeAgo(e.at)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}
