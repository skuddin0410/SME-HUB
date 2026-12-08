"use client";

import { Radio, Sw, useSettings } from "@/components/zip/settings-ui";
import { ROLE_LABEL, type MgrKind, type MgrRole } from "@/lib/maple-manager";

/** Update 75: the CMS controls for Maple, the hub manager, and its impact numbers. */
export type NudgeStat = { kind: string; shown: number; opened: number; dismissed: number; why: number; completed?: number; members: number };

const KINDS: [MgrKind, string, string][] = [
  ["requests", "Connection invitations", "When people are waiting for a reply to their invitation."],
  ["deadline", "Deadlines", "Before a tax or business deadline the member set up in My deadlines."],
  ["business", "Business page", "When the member's business page is missing details, or an owner has no page yet."],
  ["profile", "Profile", "When the photo, headline, city or bio is missing."],
  ["network", "Connections", "When the member has fewer than 5 connections."],
  ["role", "Tip by role", "One tip for owners, advisors and working professionals (below)."],
];
const KIND_NAME: Record<string, string> = { ...Object.fromEntries(KINDS.map(([k, n]) => [k, n])), welcome: "Welcome for new members" };
const Note = ({ children }: { children: React.ReactNode }) => <p className="muted small">{children}</p>;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export function ManagerBody({ stats }: { stats: NudgeStat[] | null }) {
  const { get, set } = useSettings();
  const total = (stats ?? []).reduce((a, s) => ({ shown: a.shown + Number(s.shown), opened: a.opened + Number(s.opened) }), { shown: 0, opened: 0 });
  return (
    <div className="setgrid">
      <div className="card" style={{ gridColumn: "1/-1" }}>
        <h2>Is it helping? Last 30 days</h2>
        {stats === null ? (
          <Note>The numbers appear once the database update for the hub manager (0103) has been run.</Note>
        ) : !stats.length ? (
          <Note>No suggestions shown yet. Numbers appear here as members use SMB Circle.</Note>
        ) : (
          <>
            <Note>Counts only. Nobody&rsquo;s activity is shown. &ldquo;Acted on&rdquo; means the member followed the suggestion&rsquo;s link.</Note>
            <div style={{ overflowX: "auto" }}>
              <table className="modtbl" style={{ minWidth: 560 }}>
                <thead><tr><th scope="col">Suggestion</th><th scope="col">Shown</th><th scope="col">Acted on</th><th scope="col">Rate</th><th scope="col">Not now</th><th scope="col">Asked why</th><th scope="col">Completed</th><th scope="col">Members</th></tr></thead>
                <tbody>
                  {stats.map((s) => (
                    <tr key={s.kind}><th scope="row">{KIND_NAME[s.kind] ?? s.kind}</th><td>{s.shown}</td><td>{s.opened}</td><td>{pct(Number(s.opened), Number(s.shown))}</td><td>{s.dismissed}</td><td>{s.why}</td><td>{s.completed ?? 0}</td><td>{s.members}</td></tr>
                  ))}
                  <tr><th scope="row">All</th><td>{total.shown}</td><td>{total.opened}</td><td>{pct(total.opened, total.shown)}</td><td /><td /><td /><td /></tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <h2>Maple, the hub manager</h2>
        <Sw path="on" label="Maple suggests next steps to members" />
        <Note>Off: Maple still answers questions, but raises nothing on its own. Members can also turn Maple off in their own Settings.</Note>
        <Sw path="welcome" label="Welcome new members with a launch plan" />
        <Note>Shown once, in a member&rsquo;s first week, with a checklist that ticks itself as they go.</Note>
      </div>

      <div className="card">
        <h2>How often</h2>
        <p className="small" style={{ fontWeight: 600 }}>Suggestions Maple raises on its own, per member per day</p>
        <Radio path="perDay" label="Suggestions a day" opts={[["0", "None"], ["1", "1"], ["2", "2"], ["3", "3"]]} />
        <Note>Members can always open the rest from the Maple panel. &ldquo;Not now&rdquo; hides a suggestion for 3 days.</Note>
        <p className="small" style={{ fontWeight: 600, marginTop: 8 }}>Raise a deadline this many days before</p>
        <Radio path="deadlineDays" label="Days before a deadline" opts={[["3", "3 days"], ["7", "7 days"], ["14", "14 days"], ["30", "30 days"]]} />
        <p className="small" style={{ fontWeight: 600, marginTop: 8 }}>Maple rests after the member is away for</p>
        <Radio path="idleMins" label="Minutes before Maple rests" opts={[["1", "1 minute"], ["2", "2 minutes"], ["5", "5 minutes"]]} />
      </div>

      <div className="card">
        <h2>What Maple may suggest</h2>
        {KINDS.map(([k, n, t]) => (
          <div key={k} className="stack" style={{ gap: 0 }}>
            <Sw path={`kinds.${k}`} label={n} />
            <Note>{t}</Note>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Tip by role</h2>
        <Note>One short tip for each kind of member. The link must be a page on SMB Circle, starting with &ldquo;/&rdquo;.</Note>
        {(Object.keys(ROLE_LABEL) as MgrRole[]).map((r) => {
          const tip = (get(`tips.${r}`) as [string, string, string] | undefined) ?? ["", "", ""];
          const put = (i: number, v: string) => set(`tips.${r}`, tip.map((x, j) => (j === i ? v : x)));
          return (
            <fieldset key={r} className="stack" style={{ gap: 6, border: 0, padding: 0, margin: "8px 0 0" }}>
              <legend className="small" style={{ fontWeight: 700 }}>{ROLE_LABEL[r]}</legend>
              <label className="sr" htmlFor={`mgt-${r}`}>Tip for {ROLE_LABEL[r]}</label>
              <textarea id={`mgt-${r}`} className="field" rows={2} maxLength={220} value={tip[0]} onChange={(e) => put(0, e.target.value)} />
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <label className="sr" htmlFor={`mgl-${r}`}>Button label</label>
                <input id={`mgl-${r}`} className="field" style={{ flex: "1 1 140px" }} maxLength={40} placeholder="Button label" value={tip[1]} onChange={(e) => put(1, e.target.value)} />
                <label className="sr" htmlFor={`mgh-${r}`}>Link</label>
                <input id={`mgh-${r}`} className="field" style={{ flex: "1 1 160px" }} maxLength={120} placeholder="/groups" value={tip[2]} onChange={(e) => put(2, e.target.value.trim())} />
              </div>
              {tip[2] && (!tip[2].startsWith("/") || tip[2].startsWith("//")) && <span className="small" role="alert" style={{ color: "#B3191B" }}>The link must start with &ldquo;/&rdquo;, or the tip won&rsquo;t show.</span>}
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
