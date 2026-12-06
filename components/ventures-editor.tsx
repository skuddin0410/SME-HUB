"use client";
/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fillFromWebsite, orderVentures, removeVenture, saveVenture } from "@/app/(hub)/(plain)/profile/edit/ventures-actions";
import { useImageUpload } from "@/lib/upload";
import { VENTURE_ROLES, sortVentures, ventureColour, ventureInitials, ventureYears, type Venture } from "@/lib/ventures";

type OwnPage = { id: string; name: string; slug: string };

function Logo({ v, size = 40 }: { v: Pick<Venture, "name" | "logo_url" | "company">; size?: number }) {
  const src = v.logo_url ?? v.company?.logo_url ?? null;
  return src
    ? <img src={src} alt="" className="vlogo" style={{ width: size, height: size }} />
    : <span className="vlogo" style={{ width: size, height: size, background: ventureColour(v.name) }}>{ventureInitials(v.name)}</span>;
}

/**
 * Update 56: "Businesses I run" on Edit profile. Members list every business they founded or run, with their role and
 * years, even without an SMB Circle business page. "Fill from my website" reads the business's own site for the name,
 * one line about it and the city. Up and down arrows set the order; the main business also shows beside the name.
 */
export function VenturesEditor({ initial, pages, city }: { initial: Venture[]; pages: OwnPage[]; city: string }) {
  const router = useRouter();
  const [list, setList] = useState(() => sortVentures(initial));
  const [editing, setEditing] = useState<Venture | "new" | null>(initial.length === 0 ? "new" : null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const move = (i: number, by: number) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    setList(next);
    start(async () => {
      const r = await orderVentures(next.map((v) => v.id));
      if ("error" in r) setMsg(r.error);
      router.refresh();
    });
  };
  const remove = (v: Venture) => {
    if (!window.confirm(`Remove ${v.name} from your profile?`)) return;
    start(async () => {
      const r = await removeVenture(v.id);
      if ("error" in r) return setMsg(r.error);
      setList((l) => l.filter((x) => x.id !== v.id));
      router.refresh();
    });
  };

  return (
    <div className="vedit">
      {msg && <p className="verr" role="alert">{msg}</p>}
      {list.length > 0 && (
        <ul className="vlist" aria-label="Your businesses">
          {list.map((v, i) => (
            <li key={v.id} className="vrow">
              <Logo v={v} />
              <span className="vtxt">
                <span className="vname">{v.name}{v.is_main && <span className="vpill main">Main</span>}{v.company_id && <span className="vpill hub">On SMB Circle</span>}</span>
                <span className="vsub">{[v.role, ventureYears(v), v.city].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="vact">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0 || pending} aria-label={`Move ${v.name} up`}>↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1 || pending} aria-label={`Move ${v.name} down`}>↓</button>
                <button type="button" onClick={() => setEditing(v)} disabled={pending}>Edit</button>
                <button type="button" onClick={() => remove(v)} disabled={pending}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <VentureForm key={editing === "new" ? "new" : editing.id} v={editing === "new" ? null : editing} pages={pages} city={city} first={list.length === 0}
          onCancel={list.length ? () => setEditing(null) : undefined}
          onSaved={() => { setEditing(null); setMsg(null); router.refresh(); }} />
      ) : (
        list.length < 12 && <button type="button" className="vadd" onClick={() => setEditing("new")}>+ Add a business</button>
      )}
    </div>
  );
}

function VentureForm({ v, pages, city, first, onCancel, onSaved }: { v: Venture | null; pages: OwnPage[]; city: string; first: boolean; onCancel?: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: v?.name ?? "", role: v?.role ?? "Founder", city: v?.city ?? city, start_year: v?.start_year ? String(v.start_year) : "",
    end_year: v?.end_year ? String(v.end_year) : "", current: v ? !v.end_year : true, website: v?.website ?? "", blurb: v?.blurb ?? "",
    is_main: v ? v.is_main : first, company_id: v?.company_id ?? "",
  });
  const custom = !VENTURE_ROLES.includes(f.role);
  const [otherRole, setOtherRole] = useState(custom);
  const logo = useImageUpload("avatar", v?.logo_url ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, startSave] = useTransition();
  const set = (k: keyof typeof f, val: string | boolean) => setF((x) => ({ ...x, [k]: val }));

  // typing a name that matches one of your own SMB Circle business pages links it
  const match = !f.company_id && f.name.trim().length >= 3 ? pages.find((p) => p.name.toLowerCase().includes(f.name.trim().toLowerCase())) : undefined;
  const linked = pages.find((p) => p.id === f.company_id);

  const fill = async () => {
    setErr(null); setNote(null); setReading(true);
    const r = await fillFromWebsite(f.website);
    setReading(false);
    if ("error" in r) return setErr(r.error);
    setF((x) => ({ ...x, website: r.website, name: x.name || r.name, blurb: x.blurb || r.blurb, city: r.city || x.city }));
    setNote("Filled from the website. Check the details, then save.");
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErr(null);
    const fd = new FormData(e.currentTarget);
    if (v) fd.set("id", v.id);
    if (logo.url) fd.set("logo_url", logo.url);
    startSave(async () => {
      const r = await saveVenture(fd);
      if ("error" in r) setErr(r.error); else onSaved();
    });
  };

  return (
    <form className="vform" onSubmit={submit} aria-label={v ? `Edit ${v.name}` : "Add a business"}>
      <div className="vfull vtitle">{v ? `Edit ${v.name}` : "Add a business"}</div>

      <label className="vfull">Business website <span className="vhint">optional. We can fill the rest in from it</span>
        <span className="vline">
          <input name="website" value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="canadiansme.ca" inputMode="url" />
          <button type="button" className="vbtn" onClick={fill} disabled={!f.website.trim() || reading}>{reading ? "Reading…" : "Fill from my website"}</button>
        </span>
      </label>
      {note && <p className="vfull vok" role="status">{note}</p>}

      <label className="vfull">Business name
        <input name="name" value={f.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} />
      </label>
      {match && (
        <button type="button" className="vfull vsug" onClick={() => setF((x) => ({ ...x, company_id: match.id, name: match.name }))}>
          Link to your SMB Circle page: <b>{match.name}</b>
        </button>
      )}
      {linked && <p className="vfull vok">Linked to your SMB Circle page <b>{linked.name}</b>. <button type="button" className="vlink" onClick={() => set("company_id", "")}>Unlink</button></p>}
      <input type="hidden" name="company_id" value={f.company_id} />

      <label>Your role
        <select value={otherRole ? "__other" : f.role} onChange={(e) => { if (e.target.value === "__other") { setOtherRole(true); set("role", ""); } else { setOtherRole(false); set("role", e.target.value); } }}>
          {VENTURE_ROLES.map((r) => <option key={r}>{r}</option>)}
          <option value="__other">Something else…</option>
        </select>
        {otherRole && <input aria-label="Your role" value={f.role} onChange={(e) => set("role", e.target.value)} placeholder="Editor & Publisher" maxLength={60} required />}
        <input type="hidden" name="role" value={f.role} />
      </label>
      <label>City<input name="city" value={f.city} onChange={(e) => set("city", e.target.value)} maxLength={80} /></label>
      <label>Started (year)<input name="start_year" value={f.start_year} onChange={(e) => set("start_year", e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="2018" /></label>
      <label>Ended (year)<input name="end_year" value={f.current ? "" : f.end_year} onChange={(e) => set("end_year", e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" disabled={f.current} placeholder={f.current ? "I still run it" : "2023"} /></label>
      <label className="vchk vfull"><input type="checkbox" name="current" checked={f.current} onChange={(e) => set("current", e.target.checked)} /> I still run this business</label>

      <label className="vfull">One line about it <span className="vhint">optional, up to 120 characters</span>
        <input name="blurb" value={f.blurb} onChange={(e) => set("blurb", e.target.value)} maxLength={120} placeholder="Canada's magazine for small business owners" />
      </label>
      <label className="vfull">Logo <span className="vhint">optional. A linked SMB Circle page uses its own logo</span>
        <span className="vline">
          {logo.preview && <img src={logo.preview} alt="" className="vlogo" style={{ width: 40, height: 40 }} />}
          <input type="file" accept="image/*" onChange={(e) => logo.pick(e.target.files?.[0])} />
          {logo.busy && <span className="vhint">Uploading…</span>}
        </span>
        {logo.error && <span className="verr">{logo.error}</span>}
      </label>
      <label className="vchk vfull"><input type="checkbox" name="is_main" checked={f.is_main} onChange={(e) => set("is_main", e.target.checked)} /> Make this my main business (it shows beside my name)</label>

      {err && <p className="vfull verr" role="alert">{err}</p>}
      <div className="vfull vbtns">
        {onCancel && <button type="button" className="vbtn" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="vbtn dark" disabled={saving || logo.busy}>{saving ? "Saving…" : v ? "Save changes" : "Add business"}</button>
      </div>
    </form>
  );
}
