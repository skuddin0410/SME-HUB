"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ZipAv } from "@/components/zip/bits";
import { addTeamMember, findTeamCandidates, removeTeamMember, setTeamProfile, setTeamRole, type BizState } from "@/app/(hub)/business-actions";
import { ROLES, ROLE_CAN, type Role } from "@/lib/business";
import { toast } from "@/components/toast";

export type TeamRow = { user_id: string; role: Role; title: string | null; shown: boolean; member: { full_name: string | null; avatar_url: string | null; headline: string | null } | null };
type Person = { id: string; full_name: string; headline: string | null; avatar_url: string | null };

/**
 * Update 79: the Team tab in Manage page. The owner finds any SMB Circle member by name (not only connections), gives
 * them a role and a job title, and chooses who shows on the public page. Everyone on the team can see the list.
 */
export function TeamEditor({ companyId, slug, team, isOwner, meId }: { companyId: string; slug: string; team: TeamRow[]; isOwner: boolean; meId: string }) {
  return (
    <div className="stack bztm" style={{ gap: 14 }}>
      <p className="muted small" style={{ margin: 0 }}>
        Team members marked <b>Shown on page</b> appear in the Team card on <Link href={`/businesses/${slug}`} style={{ textDecoration: "underline" }}>your business page</Link>, with their job title.
      </p>
      <ul className="bztmlist">
        {team.map((t) => <Member key={t.user_id} companyId={companyId} t={t} isOwner={isOwner} me={t.user_id === meId} />)}
      </ul>
      {isOwner ? <AddMember companyId={companyId} /> : <p className="muted small">Only the owner can add people or change roles.</p>}
    </div>
  );
}

function Member({ companyId, t, isOwner, me }: { companyId: string; t: TeamRow; isOwner: boolean; me: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(t.title ?? "");
  const [shown, setShown] = useState(t.shown);
  const [pending, start] = useTransition();
  const canEdit = isOwner || me;
  const name = t.member?.full_name || "Member";
  const save = (next: { title?: string; shown?: boolean }) =>
    start(async () => {
      const r = await setTeamProfile(companyId, t.user_id, next.title ?? title, next.shown ?? shown);
      if (r.error) toast(r.error);
      else { toast("Saved"); router.refresh(); }
    });
  return (
    <li className="bztmrow">
      <ZipAv name={name} src={t.member?.avatar_url} size="s" />
      <div className="stack grow" style={{ gap: 4, minWidth: 0 }}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <b>{name}{me ? " (you)" : ""}</b>
          <span className="tag" title={ROLE_CAN[t.role]}>{ROLES[t.role]}</span>
        </div>
        {canEdit ? (
          <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <label className="sr" htmlFor={`tt-${t.user_id}`}>Job title for {name}</label>
            <input id={`tt-${t.user_id}`} className="field bztmtitle" value={title} maxLength={60} placeholder="Job title, e.g. Marketing Manager"
              onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== (t.title ?? "") && save({ title })}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
            <label className="bztmshow"><input type="checkbox" checked={shown} disabled={pending} onChange={(e) => { setShown(e.target.checked); save({ shown: e.target.checked }); }} />Shown on page</label>
          </div>
        ) : (
          <span className="muted small">{t.title || t.member?.headline || ROLE_CAN[t.role]}</span>
        )}
      </div>
      {isOwner && t.role !== "owner" && (
        <div className="row bztmacts" style={{ gap: 6, flexWrap: "wrap" }}>
          <label className="sr" htmlFor={`tr-${t.user_id}`}>Role for {name}</label>
          <select id={`tr-${t.user_id}`} className="field" style={{ width: "auto", minHeight: 34 }} value={t.role} disabled={pending}
            onChange={(e) => start(async () => { try { await setTeamRole(companyId, t.user_id, e.target.value); router.refresh(); } catch { toast("Could not change the role. Try again."); } })}>
            {(["manager", "editor", "responder"] as const).map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
          </select>
          <button type="button" className="btn sm ghost" disabled={pending}
            onClick={() => { if (!confirm(`Remove ${name} from the team?`)) return; start(async () => { try { await removeTeamMember(companyId, t.user_id); router.refresh(); } catch { toast("Could not remove them. Try again."); } }); }}>
            Remove
          </button>
        </div>
      )}
    </li>
  );
}

function AddMember({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Person[] | null>(null);
  const [pick, setPick] = useState<Person | null>(null);
  const [state, action] = useActionState<BizState, FormData>(addTeamMember, {});
  useEffect(() => {
    if (pick) return;
    const term = q.trim();
    if (term.length < 2) { setFound(null); return; }
    const t = setTimeout(() => { findTeamCandidates(companyId, term).then(setFound).catch(() => setFound([])); }, 250);
    return () => clearTimeout(t);
  }, [q, companyId, pick]);
  useEffect(() => {
    if (!state.ok) return;
    toast("Added to the team");
    setPick(null);
    setQ("");
    setFound(null);
    router.refresh();
  }, [state, router]);
  return (
    <form action={action} className="card bztmadd" style={{ gap: 10 }}>
      <h3 style={{ margin: 0, font: "700 15px var(--display)" }}>Add a team member</h3>
      <p className="muted small" style={{ margin: 0 }}>Find anyone on SMB Circle by name: your marketing manager, sales lead, a partner. They need an SMB Circle account first.</p>
      <input type="hidden" name="company_id" value={companyId} />
      <input type="hidden" name="member" value={pick?.id ?? ""} />
      {pick ? (
        <div className="row" style={{ gap: 10 }}>
          <ZipAv name={pick.full_name} src={pick.avatar_url} size="s" />
          <div className="stack grow" style={{ gap: 0 }}><b>{pick.full_name}</b>{pick.headline && <span className="muted small">{pick.headline}</span>}</div>
          <button type="button" className="btn sm ghost" onClick={() => { setPick(null); setFound(null); }}>Change</button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="tmq" className="small" style={{ fontWeight: 600 }}>Name</label>
          <input id="tmq" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing a name" autoComplete="off" aria-describedby="tmqh" />
          <span id="tmqh" className="sr">Results appear below as you type.</span>
          {found && (
            <ul className="bztmfound" aria-live="polite">
              {found.length === 0 ? <li className="muted small">No members found. Ask them to join SMB Circle first.</li> : found.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setPick(p)}>
                    <ZipAv name={p.full_name} src={p.avatar_url} size="s" />
                    <span className="stack" style={{ gap: 0, textAlign: "left" }}><b>{p.full_name}</b>{p.headline && <span className="muted small">{p.headline}</span>}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label className="stack small" style={{ gap: 4, fontWeight: 600, flex: "1 1 200px" }}>Job title <span className="muted" style={{ fontWeight: 400 }}>(optional)</span>
          <input name="title" className="field" maxLength={60} placeholder="Marketing Manager" />
        </label>
        <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>What they can do
          <select name="role" defaultValue="editor" className="field" style={{ width: "auto" }}>
            {(["manager", "editor", "responder"] as const).map((r) => <option key={r} value={r}>{ROLES[r]}: {ROLE_CAN[r]}</option>)}
          </select>
        </label>
        <button type="submit" className="btn" disabled={!pick}>Add to team</button>
      </div>
      {state.error && <p role="alert" className="small" style={{ color: "#B91C1C", margin: 0 }}>{state.error}</p>}
    </form>
  );
}
