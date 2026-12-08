import Link from "next/link";
import { TeamHead, TeamWrap, teamViewer } from "@/components/zip/team";

export const metadata = { title: "Speed", robots: { index: false } };

type Row = { route: string; metric: string; n: number; p50: number; p75: number; p95: number };
type Page = { route: string; n: number; m: Record<string, Row> };

const COLS: [string, string, number][] = [
  // measure, column title, "slow" from (ms; CLS is a score)
  ["NAV", "Click → page", 600],
  ["TTFB", "Server reply", 800],
  ["FCP", "First paint", 1800],
  ["LCP", "Main content", 2500],
  ["INP", "Reacts to tap", 200],
  ["CLS", "Layout shift", 0.1],
];

function show(metric: string, v: number) {
  return metric === "CLS" ? v.toFixed(2) : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`;
}

/** Speed phase 0: how fast each kind of Hub page opens for members (75% of visits are this fast or faster). */
export default async function TeamSpeedPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { supabase, gate } = await teamViewer("Speed");
  if (gate) return gate;
  const days = [1, 7, 30].includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 7;
  const { data, error } = await supabase.rpc("speed_summary", { p_days: days });
  const byRoute = new Map<string, Page>();
  for (const r of (data ?? []) as Row[]) {
    const p = byRoute.get(r.route) ?? { route: r.route, n: 0, m: {} };
    p.m[r.metric] = r;
    p.n = Math.max(p.n, Number(r.n));
    byRoute.set(r.route, p);
  }
  const pages = [...byRoute.values()].sort((a, b) => (b.m.NAV?.p75 ?? b.m.TTFB?.p75 ?? 0) - (a.m.NAV?.p75 ?? a.m.TTFB?.p75 ?? 0));
  return (
    <TeamWrap>
      <TeamHead title="Speed" text="How fast each Hub page opens for members, measured in their own browsers. Each number is the time 3 in 4 visits are at or under. Slowest pages first; Slow marks where members will notice." />
      <nav className="autabs" aria-label="Period">
        {[[1, "Last 24 hours"], [7, "Last 7 days"], [30, "Last 30 days"]].map(([d, l]) => <Link key={d} className="chip" href={`?days=${d}`} aria-current={days === d ? "true" : undefined}>{l}</Link>)}
      </nav>
      <div className="card">
        {error ? <p className="small muted">The speed timings couldn&apos;t be loaded. Run migration 0110 in Supabase, then reload.</p> : pages.length ? (
          <div style={{ overflowX: "auto" }}>
            <table className="modtbl" style={{ minWidth: 640 }}>
              <thead><tr><th scope="col">Page</th>{COLS.map(([, t]) => <th key={t} scope="col">{t}</th>)}<th scope="col">Visits</th></tr></thead>
              <tbody>
                {pages.map((p) => (
                  <tr key={p.route}>
                    <td>{p.route}</td>
                    {COLS.map(([k, , slow]) => {
                      const r = p.m[k];
                      return <td key={k}>{r ? <>{show(k, r.p75)}{r.p75 >= slow ? <strong> · Slow</strong> : null}</> : <span className="muted">–</span>}</td>;
                    })}
                    <td>{p.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="small muted">No timings yet. They appear as members use SMB Circle.</p>}
      </div>
    </TeamWrap>
  );
}
