"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { ImageIcon, Lock, X } from "lucide-react";
import { cmsFindMembers, cmsSaveEvent, type EventState } from "@/app/cms/event-actions";
import { EV_PROVS, MAX_SPEAKERS, whenPreview, type PriceMode, type Speaker } from "@/lib/cms-events";
import { EV_TOPICS, EV_TYPES, EV_TZ } from "@/lib/events";
import { useImageUpload } from "@/lib/upload";
import { SaveBar } from "@/components/cms/editor-kit";
import { BTN_OUTLINE, Card, INPUT, SELECT } from "@/components/cms/ui";

/** What the editor starts from: an existing event, or the defaults for a new one. */
export type EventValues = {
  title: string; type: string; topic: string; description: string; host_kind: "hub" | "csme" | "member"; host_name?: string;
  tz: string; date: string; start: string; end: string;
  fmt: "online" | "inperson"; meeting_link: string; venue: string; city: string; prov: string;
  price: number | null; cap: number | null; cover_url: string; speakers: Speaker[];
};

const LABEL = "grid gap-1 text-[0.8125rem] font-semibold text-zinc-700";

function Err({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} className="text-[0.8125rem] font-normal text-rose-700">{text}</p> : null;
}

/**
 * CMS Phase 5a (Dec 9, SK): the event editor. One form, one Save bar. The "When" line the hub shows is previewed from
 * the date, times and time zone, so there is nothing to type twice.
 */
export function EventEditor({ eventId, start }: { eventId: string | null; start: EventValues }) {
  const [state, action, pending] = useActionState<EventState, FormData>(cmsSaveEvent.bind(null, eventId), {});
  const [v, setV] = useState(start);
  const set = <K extends keyof EventValues>(k: K, val: EventValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const f = state.fields ?? {};
  const inv = (k: string) => (f[k] ? { "aria-invalid": true as const, "aria-describedby": `ev-${k}-e` } : {});

  const [priceMode, setPriceMode] = useState<PriceMode>(start.price === null ? "tba" : start.price > 0 ? "paid" : "free");
  const cover = useImageUpload("cover", start.cover_url || null);
  const [coverGone, setCoverGone] = useState(false);
  const coverUrl = cover.url || (coverGone ? "" : start.cover_url);
  const when = whenPreview(v.date, v.start, v.end, v.tz);

  // changes the form can't see by itself: the picture and the speakers list
  const also = useMemo(() => {
    const a: string[] = [];
    if (coverUrl !== start.cover_url) a.push("Cover image");
    if (JSON.stringify(v.speakers) !== JSON.stringify(start.speakers)) a.push("Speakers");
    return a;
  }, [coverUrl, v.speakers, start.cover_url, start.speakers]);

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="cover_url" value={coverUrl} />
      <input type="hidden" name="speakers" value={JSON.stringify(v.speakers)} />
      <input type="hidden" name="host_kind" value={v.host_kind} />
      <input type="hidden" name="price_mode" value={priceMode} />
      {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid gap-4">
          <Card title="Basics">
            <div className="grid gap-3">
              <label className={LABEL}>Title
                <input name="title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={200} required className={`${INPUT} font-normal`} {...inv("title")} />
                <Err id="ev-title-e" text={f.title} />
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={LABEL}>Type
                  <select name="type" value={v.type} onChange={(e) => set("type", e.target.value)} className={`${SELECT} font-normal`} {...inv("type")}>
                    {EV_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label className={LABEL}>Topic
                  <select name="topic" value={v.topic} onChange={(e) => set("topic", e.target.value)} className={`${SELECT} font-normal`} {...inv("topic")}>
                    {EV_TOPICS.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <label className={LABEL}>Host
                  {v.host_kind === "member" ? (
                    <span className={`${INPUT} flex items-center bg-zinc-50 font-normal text-zinc-600`}>{start.host_name || "A member"}</span>
                  ) : (
                    <select aria-label="Host" value={v.host_kind} onChange={(e) => set("host_kind", e.target.value as "hub" | "csme")} className={`${SELECT} font-normal`}>
                      <option value="csme">CanadianSME</option>
                      <option value="hub">SMB Circle team</option>
                    </select>
                  )}
                </label>
              </div>
              <label className={LABEL}>Description
                <textarea name="description" value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={2000} rows={5}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[0.875rem] font-normal text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15" {...inv("description")} />
                <Err id="ev-description-e" text={f.description} />
              </label>
            </div>
          </Card>

          <Card title="When">
            <div className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
                <label className={LABEL}>Date
                  <input type="date" name="date" value={v.date} onChange={(e) => set("date", e.target.value)} className={`${INPUT} font-normal`} {...inv("date")} />
                </label>
                <label className={LABEL}>Starts
                  <input type="time" name="start" value={v.start} onChange={(e) => set("start", e.target.value)} className={`${INPUT} font-normal`} {...inv("start")} />
                </label>
                <label className={LABEL}>Ends
                  <input type="time" name="end" value={v.end} onChange={(e) => set("end", e.target.value)} className={`${INPUT} font-normal`} {...inv("end")} />
                </label>
              </div>
              <Err id="ev-date-e" text={f.date} /><Err id="ev-start-e" text={f.start} /><Err id="ev-end-e" text={f.end} />
              <label className={LABEL}>Time zone
                <select name="tz" value={v.tz} onChange={(e) => set("tz", e.target.value)} className={`${SELECT} font-normal`} {...inv("tz")}>
                  {Object.entries(EV_TZ).map(([k, [, label]]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[0.8438rem] text-sky-950" aria-live="polite">
                {when ? (
                  <>Shown on the hub as: <b>{when.shown}</b>{when.pacific && <span className="text-zinc-600"> ({when.pacific} for members in BC)</span>}</>
                ) : (
                  <>Shown on the hub as: <b>Date to be announced</b>. Add a date and start time when you have them.</>
                )}
              </p>
            </div>
          </Card>
        </div>

        <div className="grid gap-4">
          <Card title="Cover image">
            <div className="grid gap-2">
              <div className="relative grid h-36 place-items-center overflow-hidden rounded-xl border border-zinc-200 bg-gradient-to-br from-sky-700 to-blue-950 text-white">
                {cover.preview && !coverGone ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cover.preview} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <span className="flex items-center gap-2 text-[0.875rem] font-semibold"><ImageIcon className="h-4 w-4" /> No cover photo. The hub shows a picture for the type.</span>
                )}
                {cover.busy && <span className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-1 text-[0.8125rem]">Uploading…</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${BTN_OUTLINE} cursor-pointer`}>
                  {cover.preview && !coverGone ? "Change" : "Upload a photo"}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { setCoverGone(false); void cover.pick(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {cover.preview && !coverGone && (
                  <button type="button" className={BTN_OUTLINE} onClick={() => { cover.clear(); setCoverGone(true); }}>Remove</button>
                )}
                <span className="text-[0.8125rem] text-zinc-500">Wide works best (1600 × 900). Shown on the event page and in the list.</span>
              </div>
              <Err id="ev-cover_url-e" text={cover.error ?? f.cover_url} />
            </div>
          </Card>

          <Card title="Where">
            <div className="grid gap-3">
              <div role="radiogroup" aria-label="Format" className="inline-flex w-fit overflow-hidden rounded-lg border border-zinc-300">
                {(["online", "inperson"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={v.fmt === m} onClick={() => set("fmt", m)}
                    className={`px-3 py-1.5 text-[0.8438rem] font-semibold ${v.fmt === m ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>
                    {m === "online" ? "Online" : "In person"}
                  </button>
                ))}
              </div>
              <input type="hidden" name="fmt" value={v.fmt} />
              {v.fmt === "online" ? (
                <label className={LABEL}>Meeting link
                  <input name="meeting_link" value={v.meeting_link} onChange={(e) => set("meeting_link", e.target.value)} placeholder="https://zoom.us/j/…" maxLength={300} className={`${INPUT} font-normal`} {...inv("meeting_link")} />
                  <span className="flex items-center gap-1.5 text-[0.8125rem] font-normal text-zinc-500"><Lock className="h-3.5 w-3.5" /> Only members who registered for this event see the link.</span>
                  <Err id="ev-meeting_link-e" text={f.meeting_link} />
                </label>
              ) : (
                <div className="grid gap-3">
                  <label className={LABEL}>Venue
                    <input name="venue" value={v.venue} onChange={(e) => set("venue", e.target.value)} maxLength={160} placeholder="For example: Enercare Centre, Hall B" className={`${INPUT} font-normal`} {...inv("venue")} />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
                    <label className={LABEL}>City
                      <input name="city" value={v.city} onChange={(e) => set("city", e.target.value)} maxLength={80} className={`${INPUT} font-normal`} {...inv("city")} />
                    </label>
                    <label className={LABEL}>Province or territory
                      <select name="prov" value={v.prov} onChange={(e) => set("prov", e.target.value)} className={`${SELECT} font-normal`} {...inv("prov")}>
                        <option value="">Choose</option>
                        {EV_PROVS.map((p) => <option key={p}>{p}</option>)}
                      </select>
                    </label>
                  </div>
                  <Err id="ev-venue-e" text={f.venue ?? f.city ?? f.prov} />
                </div>
              )}
            </div>
          </Card>

          <Card title="Speakers">
            <Speakers list={v.speakers} onChange={(s) => set("speakers", s)} />
            <Err id="ev-speakers-e" text={f.speakers} />
          </Card>

          <Card title="Tickets">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={LABEL}>Price
                <select aria-label="Price" value={priceMode} onChange={(e) => setPriceMode(e.target.value as PriceMode)} className={`${SELECT} font-normal`}>
                  <option value="free">Free</option>
                  <option value="paid">Paid</option>
                  <option value="tba">To be announced</option>
                </select>
              </label>
              {priceMode === "paid" && (
                <label className={LABEL}>Amount (CAD, before HST)
                  <input name="price" type="number" min={1} max={10000} step={1} value={v.price ?? ""} onChange={(e) => set("price", e.target.value === "" ? null : Number(e.target.value))} className={`${INPUT} font-normal`} {...inv("price")} />
                  <Err id="ev-price-e" text={f.price} />
                </label>
              )}
              <label className={LABEL}>Capacity
                <input name="cap" type="number" min={1} max={100000} step={1} value={v.cap ?? ""} placeholder="No limit" onChange={(e) => set("cap", e.target.value === "" ? null : Number(e.target.value))} className={`${INPUT} font-normal`} {...inv("cap")} />
                <Err id="ev-cap-e" text={f.cap} />
              </label>
            </div>
          </Card>
        </div>
      </div>

      <SaveBar label={eventId === null ? "Create draft" : "Save"} pending={pending || cover.busy} also={also} />
    </form>
  );
}

/** Members (searched by name) and guests (typed), in the order they appear on the event page. */
function Speakers({ list, onChange }: { list: Speaker[]; onChange: (s: Speaker[]) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; full_name: string; headline: string }[]>([]);
  const [, start] = useTransition();
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => start(async () => setFound(await cmsFindMembers(term))), 250);
    return () => clearTimeout(t);
  }, [q]);
  const full = list.length >= MAX_SPEAKERS;
  const add = (s: Speaker) => { if (!full) onChange([...list, s]); setQ(""); setFound([]); };
  const move = (i: number, d: -1 | 1) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n); };
  return (
    <div className="grid gap-2">
      {list.length === 0 && <p className="text-[0.8438rem] text-zinc-500">No speakers yet. The event page then shows only the host.</p>}
      <ul className="grid gap-1.5">
        {list.map((s, i) => (
          <li key={`${s.user_id ?? s.name}-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-1.5">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-zinc-200 text-[0.6875rem] font-bold text-zinc-700">{s.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
            <b className="text-[0.875rem] font-semibold">{s.name}</b>
            <span className="text-[0.75rem] text-zinc-500">{s.user_id ? "Member" : "Guest"}</span>
            <input aria-label={`${s.name}'s title`} value={s.title} placeholder="Title, for example Founder, Clearwater Bookkeeping" maxLength={120}
              onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
              className="h-8 min-w-0 flex-1 rounded-md border border-zinc-200 px-2 text-[0.8125rem]" />
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="px-1 text-zinc-500 disabled:opacity-30">↑</button>
            <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="px-1 text-zinc-500 disabled:opacity-30">↓</button>
            <button type="button" aria-label={`Remove ${s.name}`} onClick={() => onChange(list.filter((_, j) => j !== i))} className="px-1 text-zinc-500 hover:text-rose-700"><X className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      {!full && (
        <div className="grid gap-1">
          <div className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a member, or type a guest's name"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (q.trim()) add({ user_id: null, name: q.trim().slice(0, 100), title: "" }); } }}
              aria-label="Add a speaker" className={`${INPUT} min-w-0 flex-1`} />
            <button type="button" className={BTN_OUTLINE} disabled={!q.trim()} onClick={() => add({ user_id: null, name: q.trim().slice(0, 100), title: "" })}>Add as guest</button>
          </div>
          {found.length > 0 && (
            <ul className="grid rounded-lg border border-zinc-200 bg-white p-1" aria-label="Members">
              {found.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => add({ user_id: m.id, name: m.full_name, title: m.headline.slice(0, 120) })} className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-50">
                    <b className="text-[0.875rem] font-semibold">{m.full_name}</b><span className="truncate text-[0.8125rem] text-zinc-500">{m.headline}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
