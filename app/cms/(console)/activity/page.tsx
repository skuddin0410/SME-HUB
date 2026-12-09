import { requireCms, pageOf, rangeOf, ENTITY_FILTERS, type CmsEvent } from "@/lib/cms";
import { zonedToUtc } from "@/lib/events";
import { ActivityList, liveNamesFor, peopleFor } from "@/components/cms/activity";
import { Card, Filters, INPUT, PageHeader, Pager, SELECT } from "@/components/cms/ui";

const SPANS = [["", "Any time"], ["today", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["custom", "Pick dates"]] as const;
const DAY = /^\d{4}-\d\d-\d\d$/;

export const metadata = { title: "Live activity" };
const SIZE = 50;

export default async function CmsActivity({ searchParams }: { searchParams: Promise<{ entity?: string; action?: string; span?: string; from?: string; to?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = pageOf(sp.page);
  const entity = ENTITY_FILTERS.some((f) => f.value === sp.entity) ? sp.entity! : "";
  const action = ["insert", "update", "delete"].includes(sp.action ?? "") ? sp.action! : "";
  // CMS review R2: a date range (Toronto days)
  const span = SPANS.some(([k]) => k === sp.span) ? sp.span! : "";
  const from = DAY.test(sp.from ?? "") ? sp.from! : "";
  const to = DAY.test(sp.to ?? "") ? sp.to! : "";
  const torontoDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(d);
  const since = span === "today" ? torontoDay(new Date()) : span === "7" ? torontoDay(new Date(Date.now() - 6 * 86_400_000)) : span === "30" ? torontoDay(new Date(Date.now() - 29 * 86_400_000)) : span === "custom" ? from : "";
  const until = span === "custom" ? to : "";
  const { supabase } = await requireCms();
  let query = supabase.from("cms_events").select("*").eq("source", "hub").order("at", { ascending: false }).range(...rangeOf(page, SIZE));
  if (entity) query = query.eq("entity", entity);
  if (action) query = query.eq("action", action);
  if (since) query = query.gte("at", zonedToUtc(since, "00:00", "ET").toISOString());
  if (until) query = query.lt("at", new Date(zonedToUtc(until, "00:00", "ET").getTime() + 86_400_000).toISOString());
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const events = (data ?? []) as CmsEvent[];
  const [people, names] = await Promise.all([peopleFor(supabase, events), liveNamesFor(supabase, events)]);

  return (
    <>
      <PageHeader title="Live activity" description="Every change on the hub as it happens: sign-ups, posts, reactions, connections, groups and more." />
      <Filters reset="/cms/activity">
        <select name="entity" defaultValue={entity} aria-label="What changed" className={SELECT}>
          <option value="">Everything</option>
          {ENTITY_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        <select name="action" defaultValue={action} aria-label="Change" className={SELECT}>
          <option value="">Created, edited or deleted</option>
          <option value="insert">Created</option>
          <option value="update">Edited</option>
          <option value="delete">Deleted</option>
        </select>
        <select name="span" defaultValue={span} aria-label="When" className={SELECT}>
          {SPANS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {span === "custom" && <>
          <input type="date" name="from" defaultValue={from} aria-label="From" className={INPUT} />
          <input type="date" name="to" defaultValue={to} aria-label="To" className={INPUT} />
        </>}
      </Filters>
      <Card flush><ActivityList events={events} people={people} names={names} /></Card>
      <Pager page={page} size={SIZE} shown={events.length} path="/cms/activity" params={{ entity, action, span, from, to }} />
    </>
  );
}
