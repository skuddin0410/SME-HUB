"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SubmitButton } from "@/components/hub-client";
import { addRequest, fulfilRequest, removeRequest, saveMatching } from "@/app/(hub)/matching-actions";
import { CONNECT_BY, REQUEST_CATEGORIES, STAGES, WAYS, label, type Matching, type MemberRequest } from "@/lib/matching";
import { toast } from "@/components/toast";

const field = "field font-normal";

/**
 * Update 65 (review item 1): Edit profile, split into clear parts. These answers power member search, the directory
 * filters and AI introductions: How you can help · What you’re looking for · Availability and connecting.
 */
export function MatchingForm({ initial }: { initial: Matching }) {
  const [state, action] = useActionState(saveMatching, {});
  return (
    <form action={action} className="flex flex-col gap-6">
      <fieldset id="help" className="grid gap-3 text-sm font-medium scroll-mt-24">
        <legend className="mb-1 text-base font-semibold">How you can help</legend>
        <label className="grid gap-1.5">Who I can help
          <input name="who_i_help" defaultValue={initial.who_i_help} maxLength={200} placeholder="For example: restaurants and cafés in the GTA, women founders" className={field} />
        </label>
        <div className="grid gap-1.5">
          <span>How I can help</span>
          <div className="flex flex-wrap gap-x-5 gap-y-2 font-normal">
            {WAYS.map(([k, l]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" name="ways" value={k} defaultChecked={initial.ways.includes(k)} />{l}</label>
            ))}
          </div>
        </div>
        <label className="grid gap-1.5">Business stage
          <select name="stage" defaultValue={initial.stage ?? ""} className={field}>
            <option value="">Not set</option>
            {STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </fieldset>
      <fieldset id="looking" className="grid gap-3 text-sm font-medium scroll-mt-24">
        <legend className="mb-1 text-base font-semibold">What you’re looking for</legend>
        <label className="grid gap-1.5">Who I want to meet
          <input name="want_to_meet" defaultValue={initial.want_to_meet} maxLength={200} placeholder="For example: marketing directors at banks and tech companies" className={field} />
        </label>
        <p className="text-xs font-normal text-muted-foreground">Need something specific right now? Add it as an active request below, so members can help.</p>
      </fieldset>
      <fieldset id="availability" className="grid gap-3 text-sm font-medium scroll-mt-24">
        <legend className="mb-1 text-base font-semibold">Availability and connecting</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5">Service area
            <input name="service_area" defaultValue={initial.service_area} maxLength={120} placeholder="Greater Toronto Area, online across Canada" className={field} />
          </label>
          <label className="grid gap-1.5">Languages spoken
            <input name="languages" defaultValue={initial.languages.join(", ")} maxLength={200} placeholder="English, French" className={field} />
            <span className="text-xs font-normal text-muted-foreground">Separate with commas. Up to 6.</span>
          </label>
        </div>
        <div className="grid gap-1.5">
          <span>Preferred way to connect</span>
          <div className="flex flex-wrap gap-x-5 gap-y-2 font-normal">
            {CONNECT_BY.map(([k, l]) => (
              <label key={k} className="flex items-center gap-2"><input type="radio" name="connect_by" value={k} defaultChecked={initial.connect_by === k} />{l}</label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 font-normal"><input type="checkbox" name="open_referrals" defaultChecked={initial.open_referrals} />I’m open to referrals: members can send me customers and introductions</label>
      </fieldset>
      {state.error && <p className="text-sm text-rose-700" role="alert">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-700" role="status">Saved. Members can now find you by these answers.</p>}
      <SubmitButton className="self-start">Save</SubmitButton>
    </form>
  );
}

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });

/** Active requests: "Looking for: packaging suppliers · Suppliers · Mississauga · needed by Dec 15" + Mark as fulfilled. */
export function RequestsEditor({ initial }: { initial: MemberRequest[] }) {
  const [list, setList] = useState(initial);
  const [f, setF] = useState({ title: "", category: "suppliers", location: "", neededBy: "" });
  const [pending, start] = useTransition();
  const router = useRouter();
  const open = list.filter((r) => r.status === "open");
  return (
    <div className="grid gap-3 text-sm">
      {open.length > 0 && (
        <ul className="grid gap-2">
          {open.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
              <span className="min-w-0 flex-1">
                <b>Looking for: {r.title}</b>
                <span className="block text-xs text-muted-foreground">{[label(REQUEST_CATEGORIES, r.category), r.location, r.needed_by ? `needed by ${day(r.needed_by)}` : ""].filter(Boolean).join(" · ")}</span>
              </span>
              <button type="button" className="rounded-full border px-3 py-1 text-xs font-semibold hover:bg-muted" disabled={pending}
                onClick={() => start(async () => { const x = await fulfilRequest(r.id); if (x.error) toast(x.error); else { setList((l) => l.map((y) => (y.id === r.id ? { ...y, status: "fulfilled" } : y))); toast("Marked as fulfilled"); router.refresh(); } })}>
                Mark as fulfilled
              </button>
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground" disabled={pending}
                onClick={() => start(async () => { const x = await removeRequest(r.id); if (x.error) toast(x.error); else setList((l) => l.filter((y) => y.id !== r.id)); })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {open.length < 3 ? (
        <form
          className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem_10rem_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await addRequest(f);
              if (r.error || !r.id) return toast(r.error ?? "Could not add it.");
              setList((l) => [{ id: r.id!, title: f.title.trim(), category: f.category, location: f.location.trim(), needed_by: f.neededBy || null, status: "open", created_at: new Date().toISOString() }, ...l]);
              setF({ title: "", category: f.category, location: "", neededBy: "" });
              toast("Request added to your profile");
            });
          }}
        >
          <label className="grid gap-1 text-xs font-medium">I’m looking for<input className={field} value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Packaging suppliers for a launch" required /></label>
          <label className="grid gap-1 text-xs font-medium">Category<select className={field} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{REQUEST_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-medium">Where<input className={field} value={f.location} maxLength={80} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Mississauga, ON" /></label>
          <label className="grid gap-1 text-xs font-medium">Needed by<input className={field} type="date" value={f.neededBy} onChange={(e) => setF({ ...f, neededBy: e.target.value })} /></label>
          <button type="submit" className="rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50" disabled={pending}>Add request</button>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">You have 3 open requests. Mark one as fulfilled to add another.</p>
      )}
    </div>
  );
}
