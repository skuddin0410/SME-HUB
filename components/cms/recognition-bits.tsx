"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BTN_OUTLINE, BTN_PRIMARY, INPUT } from "@/components/cms/ui";
import {
  recAdjust, recFindMember, recImportPreview, recImportRun, recPreviewLevels, recReverse, recSaveDiscount, recSaveLevels, recSaveSettings,
  type LevelIn, type LevelsPreview, type MemberPoints,
} from "@/app/cms/recognition-actions";

const MSG = "text-[0.8125rem]";
const Note = ({ ok, children }: { ok?: boolean; children: React.ReactNode }) => <p role="status" className={`${MSG} ${ok ? "text-emerald-700" : "text-rose-700"}`}>{children}</p>;
const Check = ({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex cursor-pointer items-start gap-3 py-2">
    <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span><span className="block text-[0.875rem] font-semibold text-zinc-900">{label}</span><span className="block text-[0.8125rem] text-zinc-500">{hint}</span></span>
  </label>
);

export function RecSettingsForm(init: { enabled: boolean; leaderboard_on: boolean; exclude_staff: boolean }) {
  const [f, setF] = useState(init);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <div>
      <Check label="Member Recognition is on" hint="When off, no points are given and levels, My rewards and the leaderboard are hidden. Points already earned are kept." checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} />
      <Check label="Show the Top Contributors leaderboard to members" hint="The team can always see it." checked={f.leaderboard_on} onChange={(v) => setF({ ...f, leaderboard_on: v })} />
      <Check label="Keep team accounts off the leaderboard" hint="Team members still earn points." checked={f.exclude_staff} onChange={(v) => setF({ ...f, exclude_staff: v })} />
      <div className="mt-3 flex items-center gap-3">
        <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => start(async () => { const r = await recSaveSettings(f); setMsg(r.ok ? { ok: true, t: "Saved." } : { ok: false, t: r.error }); })}>{busy ? "Saving…" : "Save settings"}</button>
        {msg && <Note ok={msg.ok}>{msg.t}</Note>}
      </div>
    </div>
  );
}

export function LevelsEditor({ initial }: { initial: LevelIn[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<LevelIn[]>(initial);
  const [preview, setPreview] = useState<LevelsPreview | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, start] = useTransition();
  const set = (i: number, k: "name" | "min_points", v: string) => { setPreview(null); setMsg(null); setRows(rows.map((r, j) => (j === i ? { ...r, [k]: k === "min_points" ? Math.max(0, parseInt(v || "0", 10) || 0) : v } : r))); };
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[0.875rem]">
          <thead><tr className="text-[0.75rem] uppercase tracking-wider text-zinc-500"><th className="py-2 pr-3">Level</th><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Points needed</th>{preview && <th className="py-2">Members now → after</th>}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.level} className="border-t border-zinc-100">
                <td className="py-2 pr-3 font-semibold">{r.level}</td>
                <td className="py-2 pr-3"><input className={INPUT} value={r.name} maxLength={40} aria-label={`Name of level ${r.level}`} onChange={(e) => set(i, "name", e.target.value)} /></td>
                <td className="py-2 pr-3"><input className={`${INPUT} w-28`} type="number" min={0} value={r.min_points} disabled={r.level === 1} aria-label={`Points needed for level ${r.level}`} onChange={(e) => set(i, "min_points", e.target.value)} /></td>
                {preview && <td className="py-2 text-zinc-600">{preview.levels[i]?.before ?? 0} → <strong>{preview.levels[i]?.after ?? 0}</strong></td>}
              </tr>))}
          </tbody>
        </table>
      </div>
      {preview && <p className={`${MSG} mt-3 text-zinc-700`}>{preview.up} member{preview.up === 1 ? "" : "s"} would move up and {preview.down} would move down. Nobody is notified and no rewards repeat.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => start(async () => { const r = await recPreviewLevels(rows); if (r.ok) setPreview(r.data); else setMsg({ ok: false, t: r.error }); })}>Preview changes</button>
        <button type="button" className={BTN_PRIMARY} disabled={busy || !preview} title={preview ? undefined : "Preview first"} onClick={() => start(async () => {
          const r = await recSaveLevels(rows); setMsg(r.ok ? { ok: true, t: "Levels saved. Members were recounted quietly." } : { ok: false, t: r.error }); if (r.ok) { setPreview(null); router.refresh(); }
        })}>{busy ? "Saving…" : "Save levels"}</button>
        {msg && <Note ok={msg.ok}>{msg.t}</Note>}
      </div>
    </div>
  );
}

const SRC: Record<string, string> = { like: "Like", import: "Earlier like", staff: "Team", reversal: "Reversal", workflow: "Workflow" };

export function MemberPointsTool() {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<MemberPoints[] | null>(null);
  const [pick, setPick] = useState<MemberPoints | null>(null);
  const [pts, setPts] = useState("5");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, start] = useTransition();
  const reload = (id?: string) => start(async () => {
    const r = await recFindMember(q); if (!r.ok) { setMsg({ ok: false, t: r.error }); return; }
    setFound(r.data); setPick(id ? r.data.find((m) => m.id === id) ?? null : r.data.length === 1 ? r.data[0] : null);
  });
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setMsg(null); reload(); }}>
        <input className={`${INPUT} min-w-[16rem] flex-1`} placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a member" />
        <button className={BTN_OUTLINE} disabled={busy || q.trim().length < 2}>Find</button>
      </form>
      {found && !pick && (found.length === 0 ? <p className={`${MSG} text-zinc-500`}>No member found.</p> : (
        <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">{found.map((m) => (
          <li key={m.id}><button type="button" className="w-full px-3 py-2 text-left text-[0.875rem] hover:bg-zinc-50" onClick={() => setPick(m)}><strong>{m.name}</strong> <span className="text-zinc-500">{m.email} · {m.total} points · level {m.level}</span></button></li>))}
        </ul>))}
      {pick && (
        <div className="space-y-3 rounded-lg border border-zinc-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[0.875rem]"><strong>{pick.name}</strong> <span className="text-zinc-500">{pick.email}</span> · {pick.total} points · level {pick.level}</p><button type="button" className="text-[0.8125rem] text-zinc-500 underline" onClick={() => setPick(null)}>Pick another</button></div>
          <div className="flex flex-wrap gap-2">
            <input className={`${INPUT} w-24`} type="number" value={pts} onChange={(e) => setPts(e.target.value)} aria-label="Points (use a minus sign to take away)" />
            <input className={`${INPUT} min-w-[16rem] flex-1`} placeholder="Reason the member will see, e.g. Spoke at the roundtable" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
            <button type="button" className={BTN_PRIMARY} disabled={busy || !reason.trim() || !parseInt(pts, 10)} onClick={() => start(async () => {
              const r = await recAdjust(pick.id, parseInt(pts, 10), reason); setMsg(r.ok ? { ok: true, t: "Points saved." } : { ok: false, t: r.error }); if (r.ok) { setReason(""); reload(pick.id); }
            })}>Save points</button>
          </div>
          {pick.events.length > 0 && (
            <ul className="divide-y divide-zinc-100 text-[0.8125rem]">{pick.events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className={`w-10 text-right font-bold ${e.points < 0 ? "text-zinc-500" : "text-zinc-900"}`}>{e.points > 0 ? "+" : ""}{e.points}</span>
                <span className="flex-1">{e.reason} <span className="text-zinc-500">· {SRC[e.source] ?? e.source} · {new Date(e.earned_at).toLocaleDateString("en-CA")}</span></span>
                {e.source !== "reversal" && (e.reversed ? <span className="text-zinc-400">Reversed</span> : (
                  <button type="button" className="text-rose-700 underline" disabled={busy} onClick={() => {
                    const why = window.prompt("Why are you reversing this? The member will see it.");
                    if (why?.trim()) start(async () => { const r = await recReverse(e.id, why); setMsg(r.ok ? { ok: true, t: "Reversed." } : { ok: false, t: r.error }); if (r.ok) reload(pick.id); });
                  }}>Reverse</button>))}
              </li>))}
            </ul>)}
        </div>)}
      {msg && <Note ok={msg.ok}>{msg.t}</Note>}
    </div>
  );
}

export function ImportBox() {
  const [p, setP] = useState<{ likes: number; members: number; oldest: string | null } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="space-y-3">
      {p && <p className="text-[0.875rem]">{p.likes} earlier like{p.likes === 1 ? "" : "s"} for {p.members} member{p.members === 1 ? "" : "s"}{p.oldest ? `, going back to ${new Date(p.oldest).toLocaleDateString("en-CA")}` : ""}. Likes already counted and self-likes are skipped.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => start(async () => { const r = await recImportPreview(); if (r.ok) setP(r.data); else setMsg({ ok: false, t: r.error }); })}>Check what would be imported</button>
        <button type="button" className={BTN_PRIMARY} disabled={busy || !p} onClick={() => start(async () => { const r = await recImportRun(); setMsg(r.ok ? { ok: true, t: `Imported ${r.data.imported} point${r.data.imported === 1 ? "" : "s"}.` } : { ok: false, t: r.error }); })}>{busy ? "Working…" : "Import now"}</button>
        {msg && <Note ok={msg.ok}>{msg.t}</Note>}
      </div>
    </div>
  );
}

export function DiscountsBox({ initial }: { initial: { key: string; label: string; code: string; active: boolean }[] }) {
  const router = useRouter();
  const [d, setD] = useState({ key: "", label: "", code: "", active: true });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, start] = useTransition();
  const save = (x: typeof d) => start(async () => { const r = await recSaveDiscount(x); setMsg(r.ok ? { ok: true, t: "Saved." } : { ok: false, t: r.error }); if (r.ok) { setD({ key: "", label: "", code: "", active: true }); router.refresh(); } });
  return (
    <div className="space-y-3">
      {initial.length > 0 && (
        <ul className="divide-y divide-zinc-100 text-[0.875rem]">{initial.map((x) => (
          <li key={x.key} className="flex flex-wrap items-center gap-3 py-2">
            <span className="flex-1"><strong>{x.label}</strong> <span className="text-zinc-500">· {x.code}{x.active ? "" : " · paused"}</span></span>
            <button type="button" className="text-[0.8125rem] underline" disabled={busy} onClick={() => save({ ...x, active: !x.active })}>{x.active ? "Pause" : "Turn on"}</button>
          </li>))}
        </ul>)}
      <div className="flex flex-wrap gap-2">
        <input className={`${INPUT} w-40`} placeholder="Short name, e.g. summit-25" value={d.key} onChange={(e) => setD({ ...d, key: e.target.value })} aria-label="Short name" />
        <input className={`${INPUT} min-w-[12rem] flex-1`} placeholder="What it is, e.g. 25% off Summit tickets" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} aria-label="Description" />
        <input className={`${INPUT} w-40`} placeholder="Code" value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} aria-label="Code" />
        <button type="button" className={BTN_PRIMARY} disabled={busy || !d.key.trim() || !d.label.trim() || !d.code.trim()} onClick={() => save(d)}>Add discount</button>
      </div>
      {msg && <Note ok={msg.ok}>{msg.t}</Note>}
    </div>
  );
}
