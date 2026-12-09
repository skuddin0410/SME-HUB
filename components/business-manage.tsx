"use client";
// The hub stylesheet has a .zip .grid layout rule, so these forms use [display:grid] instead of the grid class.

import { useActionState, useEffect, useRef, useState } from "react";
import { PAUSED } from "@/lib/paused";
import { addTeamMember, claimBusiness, replyInquiry, saveBusinessDetails, saveBusinessSettings, saveEvent, saveJob, savePhoto, saveProduct, saveService, sendInquiry, type BizState } from "@/app/(hub)/business-actions";
import { SubmitButton } from "@/components/hub-client";
import { Notice } from "@/components/business-form";
import { ACTIONS, DAYS, DAY_LABEL, PRICE_TYPES, ROLES, SOCIALS, type BusinessSettings, type Hours } from "@/lib/business";
import { useImageUpload } from "@/lib/upload";
import { useAttachment } from "@/components/zip/message-file";

const label = "[display:grid] gap-1.5 text-sm font-semibold";
const check = "flex items-center gap-2 text-sm";

export type DetailsValues = {
  id: string;
  about: string;
  tz: string;
  service_area: string;
  show_address: boolean;
  show_email: boolean;
  show_phone: boolean;
  show_whatsapp: boolean;
  /** Update 75: a shown detail can be for everyone or only for members connected to the business team */
  contact_vis?: Record<string, string>;
  booking_url: string;
  primary_action: string;
  appointments: boolean;
  hours: Hours;
  closures: { date: string }[];
  social: Record<string, string>;
  street: string;
  postal: string;
  email: string;
  phone: string;
  whatsapp: string;
};

/* ---------- Update 75: opening hours that are quick to set ---------- */
type Span = [string, string];
type DayState = { open: boolean; allDay: boolean; spans: Span[] };
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** The next time period starts an hour after the last one closes (so it never overlaps), two hours long. */
const nextSpan = (spans: Span[]): Span => {
  const end = Math.max(...spans.map(([, b]) => (b ? toMin(b) : 0)));
  const a = Math.min(end + 60, 22 * 60);
  return [toTime(a), toTime(Math.min(a + 120, 23 * 60 + 59))];
};
/** Periods that overlap on the same day become one (9 to 5 and 1 to 6 is saved as 9 to 6). Overnight periods stay as they are. */
const mergeSpans = (spans: Span[]): Span[] => {
  const night = spans.filter(([a, b]) => b < a);
  const day = spans.filter(([a, b]) => b > a).sort((x, y) => x[0].localeCompare(y[0]));
  const out: Span[] = [];
  for (const sp of day) {
    const last = out[out.length - 1];
    if (last && sp[0] <= last[1]) last[1] = sp[1] > last[1] ? sp[1] : last[1];
    else out.push([sp[0], sp[1]]);
  }
  return [...out, ...night];
};
const overlaps = (spans: Span[]) => {
  const day = spans.filter(([a, b]) => a && b && b > a).sort((x, y) => x[0].localeCompare(y[0]));
  return day.some((sp, i) => i > 0 && sp[0] < day[i - 1][1]);
};
const DEFAULT_SPAN: Span = ["09:00", "17:00"];
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;

function initDays(h: Hours): Record<string, DayState> {
  const out: Record<string, DayState> = {};
  for (const d of DAYS) {
    const spans = (h[d] ?? []) as Span[];
    const allDay = spans.length === 1 && spans[0][0] === "00:00" && spans[0][1] === "00:00";
    out[d] = { open: spans.length > 0, allDay, spans: spans.length && !allDay ? spans.map((x) => [x[0], x[1]] as Span) : [DEFAULT_SPAN] };
  }
  return out;
}
function toHours(days: Record<string, DayState>): Hours {
  const out: Hours = {};
  for (const d of DAYS) {
    const x = days[d];
    out[d] = !x.open ? [] : x.allDay ? [["00:00", "00:00"]] : mergeSpans(x.spans.filter(([a, b]) => /^\d\d:\d\d$/.test(a) && /^\d\d:\d\d$/.test(b) && a !== b));
  }
  return out;
}
/** "Open now" or "Closed" in the page's time zone, as the public page works it out. */
function openNow(hours: Hours, closures: string[], tz: string) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Toronto", weekday: "short", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    if (closures.includes(date)) return false;
    const day = parts.weekday.toLowerCase().slice(0, 3) as (typeof DAYS)[number];
    const prev = DAYS[(DAYS.indexOf(day) + 6) % 7];
    const t = `${parts.hour}:${parts.minute}`;
    if ((hours[day] ?? []).some(([o, c]) => (o < c ? t >= o && t < c : t >= o))) return true;
    return (hours[prev] ?? []).some(([o, c]) => o >= c && t < c);
  } catch {
    return false;
  }
}

function HoursEditor({ v }: { v: DetailsValues }) {
  const [days, setDays] = useState(() => initDays(v.hours));
  const [closures, setClosures] = useState<string[]>(v.closures.map((c) => c.date));
  const [pick, setPick] = useState("");
  const [tz, setTz] = useState(v.tz);
  const [appt, setAppt] = useState(v.appointments);
  // a page with no time zone yet takes the owner's own
  useEffect(() => {
    if (!v.tz) setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Toronto");
  }, [v.tz]);
  const set = (d: string, f: (x: DayState) => DayState) => setDays((all) => ({ ...all, [d]: f(all[d]) }));
  const copy = (to: readonly string[], from = "mon") => setDays((all) => Object.fromEntries(DAYS.map((d) => [d, to.includes(d) && d !== from ? { ...all[from], spans: all[from].spans.map((s) => [...s] as Span) } : all[d]])));
  // Update 83 (feedback round 4): "Apply to selected days": copy one day's hours to the days the owner ticks
  const [src, setSrc] = useState<(typeof DAYS)[number]>("mon");
  const [sel, setSel] = useState<(typeof DAYS)[number][]>([]);
  const [applied, setApplied] = useState("");
  const apply = () => {
    copy(sel, src);
    setApplied(`${DAY_LABEL[src]}’s hours applied to ${sel.filter((d) => d !== src).map((d) => DAY_LABEL[d]).join(", ")}.`);
    setSel([]);
  };
  const hours = toHours(days);
  // Update 83: every invalid or overlapping period is named, and its day is marked, before the owner saves
  const dayProblems = (d: (typeof DAYS)[number]): string[] => {
    const x = days[d];
    if (!x.open || x.allDay) return [];
    const out: string[] = [];
    if (x.spans.some(([a, b]) => !a || !b)) out.push(`${DAY_LABEL[d]}: enter both an opening and a closing time.`);
    if (x.spans.some(([a, b]) => a && b && a === b)) out.push(`${DAY_LABEL[d]}: the opening and closing times are the same.`);
    if (overlaps(x.spans)) out.push(`${DAY_LABEL[d]}: two time periods overlap. They’ll be saved as one.`);
    if (x.spans.filter(([a, b]) => a && b && b < a).length > 1) out.push(`${DAY_LABEL[d]}: only one period can run past midnight.`);
    // an overnight period that runs into the next day's opening
    const night = x.spans.find(([a, b]) => a && b && b < a);
    const next = DAYS[(DAYS.indexOf(d) + 1) % 7];
    const n = days[next];
    if (night && n.open && !n.allDay && n.spans.some(([a]) => a && a < night[1])) out.push(`${DAY_LABEL[d]}: the late period runs past ${DAY_LABEL[next]}’s opening time.`);
    return out;
  };
  const problems = DAYS.flatMap(dayProblems);
  const overnight = DAYS.filter((d) => days[d].open && !days[d].allDay && days[d].spans.some(([a, b]) => a && b && b < a));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <fieldset className="bzhours">
      <legend>Opening hours</legend>
      <input type="hidden" name="hours_json" value={JSON.stringify(hours)} />
      <input type="hidden" name="closures" value={closures.join(" ")} />
      <div className="bzpresets" role="group" aria-label="Quick set">
        <button type="button" className="btn sm ghost" onClick={() => copy(WEEKDAYS)}>Copy Monday to all weekdays</button>
        <button type="button" className="btn sm ghost" onClick={() => copy(DAYS)}>Copy Monday to every day</button>
        <label className="bzcheck"><input type="checkbox" name="appointments" checked={appt} onChange={(e) => setAppt(e.target.checked)} /> By appointment</label>
      </div>
      <div className="bzapply" role="group" aria-labelledby="bzapplyl">
        <span id="bzapplyl" className="bzlabel">Apply to selected days</span>
        <label className="bzfield bzsrc">Copy the hours of
          <select className="field" value={src} onChange={(e) => setSrc(e.target.value as (typeof DAYS)[number])}>{DAYS.map((d) => <option key={d} value={d}>{DAY_LABEL[d]}</option>)}</select>
        </label>
        <span className="bzdaypick" role="group" aria-label="Days to apply them to">
          {DAYS.map((d) => (
            <label key={d} className={`bzdp${sel.includes(d) ? " on" : ""}${d === src ? " src" : ""}`}>
              <input type="checkbox" checked={sel.includes(d)} disabled={d === src} onChange={(e) => setSel((x) => (e.target.checked ? [...x, d] : x.filter((y) => y !== d)))} />
              {DAY_LABEL[d].slice(0, 3)}
            </label>
          ))}
        </span>
        <button type="button" className="btn sm" disabled={!sel.filter((d) => d !== src).length} onClick={apply}>Apply</button>
        <span className="small muted" aria-live="polite">{applied}</span>
      </div>
      <ul className="bzdays">
        {DAYS.map((d) => {
          const x = days[d];
          return (
            <li key={d} className={`${x.open ? "" : "closed"}${dayProblems(d).length ? " bad" : ""}`}>
              <span className="bzday">{DAY_LABEL[d]}</span>
              <label className="bzswitch">
                <input type="checkbox" role="switch" checked={x.open} onChange={(e) => set(d, (y) => ({ ...y, open: e.target.checked }))} aria-label={`${DAY_LABEL[d]} open`} />
                <span>{x.open ? "Open" : "Closed"}</span>
              </label>
              {x.open && (
                <div className="bzspans">
                  <label className="bzcheck"><input type="checkbox" checked={x.allDay} onChange={(e) => set(d, (y) => ({ ...y, allDay: e.target.checked }))} /> Open 24 hours</label>
                  {!x.allDay &&
                    x.spans.map(([a, b], i) => (
                      <span key={i} className="bzspan">
                        <input type="time" value={a} aria-invalid={dayProblems(d).length ? true : undefined} aria-label={`${DAY_LABEL[d]} opens${i ? ` (period ${i + 1})` : ""}`} className="field" onChange={(e) => set(d, (y) => ({ ...y, spans: y.spans.map((s, j) => (j === i ? [e.target.value, s[1]] : s)) }))} />
                        <span aria-hidden="true">to</span>
                        <input type="time" value={b} aria-invalid={dayProblems(d).length ? true : undefined} aria-label={`${DAY_LABEL[d]} closes${i ? ` (period ${i + 1})` : ""}`} className="field" onChange={(e) => set(d, (y) => ({ ...y, spans: y.spans.map((s, j) => (j === i ? [s[0], e.target.value] : s)) }))} />
                        {i > 0 && <button type="button" className="btn sm ghost" aria-label={`Remove ${DAY_LABEL[d]} period ${i + 1}`} onClick={() => set(d, (y) => ({ ...y, spans: y.spans.filter((_, j) => j !== i) }))}>Remove</button>}
                      </span>
                    ))}
                  {!x.allDay && x.spans.length < 3 && (
                    <button type="button" className="bzadd" onClick={() => set(d, (y) => ({ ...y, spans: [...y.spans, nextSpan(y.spans)] }))}>+ Add another time period</button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {problems.length > 0 && <div role="alert" className="bzwarn"><b>Check these hours before saving:</b>{problems.map((t) => <span key={t} className="bzwl">{t}</span>)}</div>}
      {overnight.length > 0 && <p className="bzhint">{overnight.map((d) => DAY_LABEL[d]).join(", ")}: closes after midnight.</p>}

      <div className="bzclosed">
        <span className="bzlabel">Closed on these dates (holidays and temporary closures)</span>
        <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <label className="sr-only" htmlFor="bzpick">Add a date</label>
          <input id="bzpick" type="date" min={today} value={pick} onChange={(e) => setPick(e.target.value)} className="field" />
          <button type="button" className="btn sm ghost" disabled={!pick || closures.includes(pick)} onClick={() => { setClosures((c) => [...c, pick].sort()); setPick(""); }}>Add date</button>
        </span>
        {closures.length > 0 && (
          <ul className="bzchips">
            {closures.map((c) => (
              <li key={c}>
                {new Date(`${c}T12:00:00`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                <button type="button" aria-label={`Remove ${c}`} onClick={() => setClosures((all) => all.filter((x) => x !== c))}>×</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="bztz">
        <label className="bzfield">
          Time zone
          <input name="tz" value={tz} onChange={(e) => setTz(e.target.value)} className="field font-normal" list="bztzlist" />
        </label>
        <datalist id="bztzlist">
          {["America/St_Johns", "America/Halifax", "America/Toronto", "America/Winnipeg", "America/Regina", "America/Edmonton", "America/Vancouver", "America/Whitehorse"].map((z) => <option key={z} value={z} />)}
        </datalist>
        <button type="button" className="btn sm ghost" onClick={() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Toronto")}>Use my time zone</button>
      </div>
      <p className="bzpreview" aria-live="polite">
        Your page shows right now: <b className={openNow(hours, closures, tz) ? "open" : "closed"}>{openNow(hours, closures, tz) ? "Open now" : "Closed"}</b>
        {appt ? " · By appointment" : ""}
      </p>
    </fieldset>
  );
}

/* ---------- Update 75: each contact detail with its own "who sees it" choice, beside it ---------- */
type Vis = "hidden" | "public" | "connections";
const VIS_LABEL: Record<Vis, string> = { hidden: "Only me and my team", public: "Everyone", connections: "My connections only" };

function VisChoice({ name, value, onChange, what }: { name: string; value: Vis; onChange: (v: Vis) => void; what: string }) {
  return (
    <label className="bzvis">
      <span>Who sees {what}</span>
      <select name={`vis_${name}`} value={value} onChange={(e) => onChange(e.target.value as Vis)} className="field font-normal">
        {(Object.keys(VIS_LABEL) as Vis[]).map((k) => <option key={k} value={k}>{VIS_LABEL[k]}</option>)}
      </select>
    </label>
  );
}

function ContactEditor({ v }: { v: DetailsValues }) {
  const start = (show: boolean, key: string): Vis => (!show ? "hidden" : v.contact_vis?.[key] === "connections" ? "connections" : "public");
  const [vis, setVis] = useState<Record<string, Vis>>({
    address: start(v.show_address, "address"),
    email: start(v.show_email, "email"),
    phone: start(v.show_phone, "phone"),
    whatsapp: start(v.show_whatsapp, "whatsapp"),
  });
  const [val, setVal] = useState({ street: v.street, postal: v.postal, email: v.email, phone: v.phone, whatsapp: v.whatsapp });
  const on = (k: string) => (x: Vis) => setVis((all) => ({ ...all, [k]: x }));
  const text = (k: keyof typeof val) => (e: React.ChangeEvent<HTMLInputElement>) => setVal((all) => ({ ...all, [k]: e.target.value }));
  const shown = (level: Vis) =>
    ([
      ["address", [val.street, val.postal].filter(Boolean).join(", ")],
      ["email", val.email],
      ["phone", val.phone],
      ["whatsapp", val.whatsapp ? `WhatsApp ${val.whatsapp}` : ""],
    ] as const).filter(([k, x]) => x && vis[k] === level).map(([, x]) => x);
  return (
    <fieldset className="bzcontact">
      <legend>Contact details</legend>
      <p className="bzhint">Each detail stays private until you choose who sees it.</p>
      <div className="bzcrow">
        <div className="bzpair">
          <label className="bzfield">Street address<input name="street" maxLength={120} value={val.street} onChange={text("street")} className="field font-normal" /></label>
          <label className="bzfield">Postal code<input name="postal" maxLength={10} value={val.postal} onChange={text("postal")} className="field font-normal" /></label>
        </div>
        <VisChoice name="address" what="your address" value={vis.address} onChange={on("address")} />
      </div>
      <div className="bzcrow">
        <label className="bzfield">Email<input name="email" type="email" maxLength={120} value={val.email} onChange={text("email")} className="field font-normal" /></label>
        <VisChoice name="email" what="your email" value={vis.email} onChange={on("email")} />
      </div>
      <div className="bzcrow">
        <label className="bzfield">Phone<input name="phone" maxLength={30} value={val.phone} onChange={text("phone")} className="field font-normal" /></label>
        <VisChoice name="phone" what="your phone" value={vis.phone} onChange={on("phone")} />
      </div>
      <div className="bzcrow">
        <label className="bzfield">WhatsApp<input name="whatsapp" maxLength={30} value={val.whatsapp} onChange={text("whatsapp")} className="field font-normal" /></label>
        <VisChoice name="whatsapp" what="your WhatsApp" value={vis.whatsapp} onChange={on("whatsapp")} />
      </div>
      <div className="bzcpreview" aria-live="polite">
        <b>Preview of your public page</b>
        <p><span>Everyone sees:</span> {shown("public").join(" · ") || "no contact details"}</p>
        <p><span>Your connections also see:</span> {shown("connections").join(" · ") || "nothing more"}</p>
      </div>
      <label className="bzfield">
        Area you serve
        <input name="service_area" maxLength={120} placeholder="Greater Toronto Area" defaultValue={v.service_area} className="field font-normal" />
      </label>
    </fieldset>
  );
}

/** Hours, contact details with a "who sees it" choice for each, and the main button on the page. */
export function DetailsForm({ v, bare = false }: { v: DetailsValues; bare?: boolean }) {
  const [state, action] = useActionState<BizState, FormData>(saveBusinessDetails, {});
  // CMS Phase 4b: "bare" gives just the fields, for the CMS editor's one form and one Save bar
  const Shell = bare ? "div" : "form";
  return (
    <Shell {...(bare ? {} : { action })} className="flex flex-col gap-5">
      {!bare && <input type="hidden" name="id" value={v.id} />}
      <label className={label}>
        About
        <textarea name="about" rows={4} maxLength={2000} defaultValue={v.about} className="field font-normal" />
      </label>

      <HoursEditor v={v} />
      <ContactEditor v={v} />

      <fieldset className="bzlinks">
        <legend>Main button and links</legend>
        <label className={label}>
          Main button
          <select name="primary_action" defaultValue={v.primary_action} className="field font-normal">
            {Object.entries(ACTIONS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Booking link
          <input name="booking_url" maxLength={200} placeholder="https://" defaultValue={v.booking_url} className="field font-normal" />
        </label>
        {SOCIALS.map((s) => (
          <label key={s} className={label}>
            <span className="capitalize">{s}</span>
            <input name={`social_${s}`} maxLength={200} placeholder="https://" defaultValue={v.social[s] ?? ""} className="field font-normal" />
          </label>
        ))}
      </fieldset>
      {!bare && <Notice state={state} />}
      {!bare && <SubmitButton className="self-start">Save details</SubmitButton>}
    </Shell>
  );
}

export function ServiceForm({ companyId, service }: { companyId: string; service?: { id: string; name: string; description: string; price_type: string; price: number | null } }) {
  const [state, action] = useActionState<BizState, FormData>(saveService, {});
  const photo = useImageUpload("post");
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      action={async (fd) => {
        await action(fd);
        if (!service) ref.current?.reset();
      }}
      className="[display:grid] gap-3 sm:grid-cols-2"
    >
      <input type="hidden" name="company_id" value={companyId} />
      {service && <input type="hidden" name="id" value={service.id} />}
      <label className={label}>
        Service
        <input name="name" required maxLength={80} defaultValue={service?.name} className="field font-normal" />
      </label>
      <div className="[display:grid] grid-cols-2 gap-2">
        <label className={label}>
          Pricing
          <select name="price_type" defaultValue={service?.price_type ?? "quote"} className="field font-normal">
            {Object.entries(PRICE_TYPES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Price (CAD)
          <input name="price" inputMode="decimal" defaultValue={service?.price ?? ""} className="field font-normal" />
        </label>
      </div>
      <label className={`${label} sm:col-span-2`}>
        Short description
        <input name="description" maxLength={300} defaultValue={service?.description} className="field font-normal" />
      </label>
      <label className={label}>
        Photo (optional)
        <input type="file" accept="image/*" className="text-sm font-normal" onChange={(e) => photo.pick(e.target.files?.[0])} />
      </label>
      <input type="hidden" name="photo_url" value={photo.url} />
      <div className="flex items-end gap-3">
        <SubmitButton disabled={photo.busy}>{service ? "Save service" : "Add service"}</SubmitButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

export function TeamAdd({ companyId, candidates }: { companyId: string; candidates: { id: string; full_name: string }[] }) {
  const [state, action] = useActionState<BizState, FormData>(addTeamMember, {});
  if (candidates.length === 0) return <p className="text-sm text-muted-foreground">Connect with members first, then you can add them here.</p>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="company_id" value={companyId} />
      <label className={label}>
        Connection
        <select name="member" required className="field font-normal">
          <option value="">Choose a person</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_name}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Role
        <select name="role" defaultValue="editor" className="field font-normal">
          {Object.entries(ROLES)
            .filter(([k]) => k !== "owner")
            .map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
        </select>
      </label>
      <SubmitButton>Add to team</SubmitButton>
      <Notice state={state} />
    </form>
  );
}

export function InquiryForm({ companyId, quote }: { companyId: string; quote?: boolean }) {
  const [state, action] = useActionState<BizState, FormData>(sendInquiry, {});
  return (
    <form action={action} className="[display:grid] gap-2">
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="kind" value={quote ? "quote" : "message"} />
      <label className={label}>
        {quote ? "What do you need a quote for?" : "Your message"}
        <textarea name="body" required rows={3} maxLength={2000} className="field font-normal" />
      </label>
      <Notice state={state} />
      <SubmitButton className="self-start">{quote ? "Request a quote" : "Send message"}</SubmitButton>
    </form>
  );
}

export function ReplyForm({ inquiryId }: { inquiryId: string }) {
  const [state, action] = useActionState<BizState, FormData>(replyInquiry, {});
  const ref = useRef<HTMLFormElement>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  // Dec 4: a reply can carry one file (a quote, a price list, a photo)
  const file = useAttachment(setFileErr);
  return (
    <form
      ref={ref}
      action={async (fd) => {
        if (file.busy) return;
        await action(fd);
        ref.current?.reset();
        file.clear();
      }}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="inquiry_id" value={inquiryId} />
      {file.ready && file.att && (
        <>
          <input type="hidden" name="file_path" value={file.att.path} />
          <input type="hidden" name="file_name" value={file.att.name} />
        </>
      )}
      <textarea name="body" required={!file.att} rows={2} maxLength={2000} aria-label="Your reply" className="field" />
      {file.chip}
      {fileErr && <p role="alert" className="text-sm text-rose-700">{fileErr}</p>}
      <Notice state={state} />
      <div className="flex items-center gap-2">
        {file.button}
        <SubmitButton className="self-start" disabled={file.busy}>Reply</SubmitButton>
      </div>
    </form>
  );
}

export function ClaimForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState<BizState, FormData>(claimBusiness, {});
  return (
    <form action={action} className="[display:grid] gap-2">
      <input type="hidden" name="company_id" value={companyId} />
      <label className={label}>
        How are you connected to this business?
        <textarea name="evidence" required minLength={10} rows={3} maxLength={1000} className="field font-normal" />
      </label>
      {state.ok ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Sent. The team will review your claim.</p> : <Notice state={state} />}
      <SubmitButton className="self-start">Send claim</SubmitButton>
    </form>
  );
}

/** Staff only: how the directory behaves for everyone. */
export function SettingsForm({ s }: { s: BusinessSettings }) {
  const [state, action] = useActionState<BizState, FormData>(saveBusinessSettings, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="[display:grid] gap-4 sm:grid-cols-2">
        <label className={label}>
          Who can create pages
          <select name="create_mode" defaultValue={s.create_mode} className="field font-normal">
            <option value="all">Every active member</option>
            <option value="paid">Paid plans only</option>
          </select>
        </label>
        <label className={label}>
          Pages per member
          <input name="member_limit" type="number" min={0} max={50} defaultValue={s.member_limit} className="field font-normal" />
        </label>
      </div>
      <label className={check}>
        <input type="checkbox" name="pub_approval" defaultChecked={s.pub_approval} /> New pages need team approval before they go live
      </label>
      <label className={check}>
        <input type="checkbox" name="review_approval" defaultChecked={s.review_approval} /> Reviews need team approval before they show
      </label>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 text-sm font-semibold">Tabs on a business page</legend>
        {(["photos", "events", "jobs", "shop"] as const).filter((t) => !(t === "jobs" && PAUSED.jobs)).map((t) => (
          <label key={t} className={check}>
            <input type="checkbox" name={`tab_${t}`} defaultChecked={s.tabs[t]} /> <span className="capitalize">{t}</span>
          </label>
        ))}
        {/* Dec 7 (SK): Jobs is removed; keep the saved choice so it comes back as it was if Jobs returns */}
        {PAUSED.jobs && s.tabs.jobs && <input type="hidden" name="tab_jobs" value="on" />}
      </fieldset>
      <label className={label}>
        Categories (one per line)
        <textarea name="categories" rows={8} defaultValue={s.categories.join("\n")} className="field font-normal" />
      </label>
      <label className={label}>
        Review criteria (one per line, up to 6)
        <textarea name="criteria" rows={3} defaultValue={s.criteria.join("\n")} className="field font-normal" />
      </label>
      <Notice state={state} />
      <SubmitButton className="self-start">Save settings</SubmitButton>
    </form>
  );
}

/** Runs the form action, then clears the form once it saved (for "add another" forms). */
function useAddForm(action: (fd: FormData) => void | Promise<void>, state: BizState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return { ref, action };
}

export function PhotoForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState<BizState, FormData>(savePhoto, {});
  const photo = useImageUpload("post");
  const f = useAddForm(action, state);
  return (
    <form ref={f.ref} action={f.action} className="[display:grid] gap-3 sm:grid-cols-2">
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="url" value={photo.url} />
      <label className={label}>
        Photo
        <input type="file" accept="image/*" required className="text-sm font-normal" onChange={(e) => photo.pick(e.target.files?.[0])} />
        {photo.busy && <span className="text-xs font-normal text-muted-foreground">Uploading…</span>}
      </label>
      <label className={label}>
        Caption (optional)
        <input name="caption" maxLength={140} className="field font-normal" />
      </label>
      {photo.error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{photo.error}</p>}
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton disabled={photo.busy || !photo.url}>Add photo</SubmitButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

export function ProductForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState<BizState, FormData>(saveProduct, {});
  const photo = useImageUpload("post");
  const f = useAddForm(action, state);
  return (
    <form ref={f.ref} action={f.action} className="[display:grid] gap-3 sm:grid-cols-2">
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="photo_url" value={photo.url} />
      <label className={label}>
        Product
        <input name="name" required maxLength={80} className="field font-normal" />
      </label>
      <label className={label}>
        Price (CAD)
        <input name="price" required inputMode="decimal" className="field font-normal" />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Short description
        <input name="description" maxLength={300} className="field font-normal" />
      </label>
      <label className={label}>
        Photo (optional)
        <input type="file" accept="image/*" className="text-sm font-normal" onChange={(e) => photo.pick(e.target.files?.[0])} />
      </label>
      <label className={`${check} self-end`}>
        <input type="checkbox" name="sold_out" /> Sold out
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton disabled={photo.busy}>Add product</SubmitButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

export function JobForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState<BizState, FormData>(saveJob, {});
  const f = useAddForm(action, state);
  return (
    <form ref={f.ref} action={f.action} className="[display:grid] gap-3 sm:grid-cols-2">
      <input type="hidden" name="company_id" value={companyId} />
      <label className={label}>
        Job title
        <input name="title" required maxLength={100} className="field font-normal" />
      </label>
      <label className={label}>
        Type
        <select name="job_type" className="field font-normal">
          {["full-time", "part-time", "contract", "seasonal", "internship"].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Where
        <input name="location" maxLength={100} placeholder="Toronto, ON or Remote" className="field font-normal" />
      </label>
      <label className={label}>
        How to apply (link)
        <input name="apply_url" maxLength={200} className="field font-normal" />
      </label>
      <label className={`${label} sm:col-span-2`}>
        About the job
        <textarea name="description" rows={3} maxLength={1500} className="field font-normal" />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton>Post job</SubmitButton>
        <Notice state={state} />
      </div>
    </form>
  );
}

export function EventForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState<BizState, FormData>(saveEvent, {});
  const f = useAddForm(action, state);
  const [offset, setOffset] = useState("0");
  useEffect(() => setOffset(String(new Date().getTimezoneOffset())), []);
  return (
    <form ref={f.ref} action={f.action} className="[display:grid] gap-3 sm:grid-cols-2">
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="tz_offset" value={offset} />
      <label className={`${label} sm:col-span-2`}>
        Event name
        <input name="title" required maxLength={100} className="field font-normal" />
      </label>
      <label className={label}>
        Starts
        <input name="starts_local" type="datetime-local" required className="field font-normal" />
      </label>
      <label className={label}>
        Ends (optional)
        <input name="ends_local" type="datetime-local" className="field font-normal" />
      </label>
      <label className={label}>
        Where
        <input name="location" maxLength={120} className="field font-normal" />
      </label>
      <label className={label}>
        Link (optional)
        <input name="url" maxLength={200} className="field font-normal" />
      </label>
      <label className={`${label} sm:col-span-2`}>
        About the event
        <textarea name="description" rows={2} maxLength={1000} className="field font-normal" />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton>Add event</SubmitButton>
        <Notice state={state} />
      </div>
    </form>
  );
}
