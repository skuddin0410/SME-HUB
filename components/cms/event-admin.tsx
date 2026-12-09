import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Copy, Download, ExternalLink } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { evWhen } from "@/lib/events";
import { localInputs, registrationStats, type Registration, type Speaker } from "@/lib/cms-events";
import { plural } from "@/lib/cms-words";
import { cmsDeleteEvent, cmsDuplicateEvent, cmsSetEventFlagship, cmsSetEventStatus } from "@/app/cms/event-actions";
import { EventEditor, type EventValues } from "@/components/cms/event-editor";
import { EventRegistrations } from "@/components/cms/event-registrations";
import { TypedDelete } from "@/components/cms/editor-kit";
import { ConfirmSubmit } from "@/components/cms/client";
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card } from "@/components/cms/ui";

const TABS = [["details", "Details"], ["registrations", "Registrations and check-in"], ["status", "Status"]] as const;
type Tab = (typeof TABS)[number][0];

const NEW_EVENT: EventValues = {
  title: "", type: "Webinar", topic: "Community", description: "", host_kind: "csme", tz: "ET", date: "", start: "12:00", end: "13:00",
  fmt: "online", meeting_link: "", venue: "", city: "", prov: "", price: 0, cap: null, cover_url: "", speakers: [],
};

function Back() {
  return <Link href="/cms/content/events" className="flex w-fit items-center gap-1 text-[0.8438rem] text-zinc-500 hover:text-zinc-900"><ChevronLeft className="h-4 w-4" /> Events</Link>;
}

/** CMS Phase 5a (Dec 9, SK): "New event" in the CMS. It starts as a draft. */
export function NewEventPage() {
  return (
    <>
      <Back />
      <div>
        <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">New event</h1>
        <p className="text-[0.875rem] text-zinc-500">It’s saved as a draft. Members see it once you publish it on the Status tab.</p>
      </div>
      <EventEditor eventId={null} start={NEW_EVENT} />
    </>
  );
}

/** CMS Phase 5a (Dec 9, SK): one event, with Details, Registrations and check-in, and Status tabs. */
export async function EventAdminPage({ id, tab: rawTab }: { id: string; tab?: string }) {
  const tab: Tab = TABS.some(([k]) => k === rawTab) ? (rawTab as Tab) : "details";
  const { supabase } = await requireCms("content");
  const [{ data: row }, { data: priv }, { data: sp }, regsRes] = await Promise.all([
    supabase.from("hub_events").select("*").eq("id", id).maybeSingle(),
    supabase.from("hub_event_private").select("meeting_link").eq("event_id", id).maybeSingle(),
    supabase.from("event_speakers").select("user_id, name, title").eq("event_id", id).order("position"),
    supabase.rpc("cms_event_registrations", { p_event: id }),
  ]);
  if (!row) notFound();
  const e = row as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const regs = (regsRes.data ?? []) as Registration[];
  const stats = registrationStats(regs, e.cap ?? null);
  const hub = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const host = e.host_kind === "member" && e.host_id
    ? ((await supabase.from("profiles").select("full_name").eq("id", e.host_id).maybeSingle()).data as { full_name: string } | null)?.full_name
    : undefined;

  const s = localInputs(e.starts_at, e.tz);
  const en = localInputs(e.ends_at, e.tz);
  const start: EventValues = {
    title: e.title, type: e.type, topic: e.topic, description: e.description ?? "", host_kind: e.host_kind, host_name: host,
    tz: e.tz, date: s.date, start: s.time, end: en.time,
    fmt: e.fmt, meeting_link: (priv as { meeting_link: string } | null)?.meeting_link ?? "", venue: e.venue ?? "", city: e.city ?? "", prov: e.prov ?? "",
    price: e.price, cap: e.cap, cover_url: e.cover_url ?? "", speakers: ((sp ?? []) as Speaker[]).map((x) => ({ user_id: x.user_id, name: x.name, title: x.title })),
  };
  const draft = e.status === "draft";
  const cancelled = !!e.cancelled_at;

  return (
    <>
      <Back />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">{e.title}</h1>
            {cancelled ? <Badge tone="rose">Cancelled</Badge> : draft ? <Badge tone="amber">Draft</Badge> : <Badge tone="green">Published</Badge>}
            {e.flagship && <Badge tone="blue">Flagship</Badge>}
          </div>
          <p className="text-[0.875rem] text-zinc-500">{e.type} · {evWhen(e as never)} · {plural(stats.registered, "registration")}</p>
        </div>
        <span className="flex-1" />
        <form action={cmsDuplicateEvent.bind(null, id)}>
          <ConfirmSubmit className={BTN_OUTLINE} confirm="Make a draft copy one month later, with the same details and speakers? Registrations are not copied.">
            <Copy className="h-4 w-4" /> Duplicate for next month
          </ConfirmSubmit>
        </form>
        {!draft && <a href={`${hub}/events/${e.slug}`} target="_blank" rel="noreferrer" className={BTN_OUTLINE}>View on hub <ExternalLink className="h-3.5 w-3.5" /></a>}
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-zinc-200" aria-label="Event sections">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/cms/content/events/${id}${k === "details" ? "" : `?tab=${k}`}`} aria-current={tab === k ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2 text-[0.875rem] font-semibold ${tab === k ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}>
            {label}{k === "registrations" ? ` (${stats.registered})` : ""}
          </Link>
        ))}
      </nav>

      {tab === "details" && <EventEditor key={String(e.updated_at)} eventId={id} start={start} />}

      {tab === "registrations" && (
        <div className="grid gap-4">
          {regsRes.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">The list couldn’t be loaded. Reload the page.</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat n={stats.registered} label={e.cap ? `Registered of ${e.cap.toLocaleString("en-CA")} places` : "Registered"} />
            <Stat n={stats.checked} label={`Checked in (${stats.checkedPct}%)`} />
            <Stat n={stats.left ?? "No limit"} label={stats.left === null ? "Places" : "Places left"} />
          </div>
          <div className="flex justify-end">
            <a href={`/cms/event-export/${id}`} className={BTN_OUTLINE}><Download className="h-4 w-4" /> Export CSV</a>
          </div>
          <EventRegistrations eventId={id} rows={regs} />
        </div>
      )}

      {tab === "status" && (
        <div className="grid gap-4 lg:max-w-3xl">
          <Card title="Status">
            <div className="grid gap-3">
              <p className="text-[0.875rem] text-zinc-600">
                {cancelled ? "This event is cancelled. The hub shows it as cancelled and registration is closed."
                  : draft ? "This event is a draft. Only the team can see it."
                  : "This event is published. Members can see it and register."}
              </p>
              <div className="flex flex-wrap gap-2">
                {draft ? (
                  <form action={cmsSetEventStatus.bind(null, id, "publish")}><ConfirmSubmit className={BTN_PRIMARY}>Publish</ConfirmSubmit></form>
                ) : (
                  <form action={cmsSetEventStatus.bind(null, id, "draft")}>
                    <ConfirmSubmit className={BTN_OUTLINE} confirm={`Move ${e.title} back to draft? Members stop seeing it; ${plural(stats.registered, "registration")} stay.`}>Move back to draft</ConfirmSubmit>
                  </form>
                )}
                {cancelled ? (
                  <form action={cmsSetEventStatus.bind(null, id, "restore")}><ConfirmSubmit className={BTN_OUTLINE}>The event is on again</ConfirmSubmit></form>
                ) : (
                  <form action={cmsSetEventStatus.bind(null, id, "cancel")}>
                    <ConfirmSubmit className={BTN_OUTLINE} confirm={`Cancel ${e.title}? It stays on the hub marked as cancelled, and registration closes.`}>Cancel the event</ConfirmSubmit>
                  </form>
                )}
              </div>
            </div>
          </Card>
          <Card title="Flagship">
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex-1 text-[0.875rem] text-zinc-600">A flagship event is a CanadianSME headline event, featured at the top of the Events page.</p>
              <form action={cmsSetEventFlagship.bind(null, id, !e.flagship)}>
                <ConfirmSubmit className={BTN_OUTLINE}>{e.flagship ? "Remove flagship" : "Make it a flagship event"}</ConfirmSubmit>
              </form>
            </div>
          </Card>
          <section className="rounded-2xl border border-rose-200 bg-white p-4">
            <h2 className="text-[0.9062rem] font-bold text-rose-700">Danger zone</h2>
            <p className="mb-3 mt-1 text-[0.8438rem] text-zinc-600">
              Deleting removes the event, its {plural(stats.registered, "registration")} and its check-ins for good. This cannot be undone.
              {!cancelled && !draft && " To keep the record, cancel the event instead."}
            </p>
            <TypedDelete action={cmsDeleteEvent.bind(null, id)} name={e.title} what="event title" button="Delete event" />
          </section>
        </div>
      )}
    </>
  );
}

function Stat({ n, label }: { n: number | string; label: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3">
      <b className="block font-jakarta text-[1.375rem] font-extrabold tabular-nums">{typeof n === "number" ? n.toLocaleString("en-CA") : n}</b>
      <span className="text-[0.8125rem] text-zinc-500">{label}</span>
    </div>
  );
}
