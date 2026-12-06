import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { threadArchive, threadStats } from "@/lib/threads";
import { THREAD_DAYS } from "@/lib/threads-shared";
import { Ic } from "@/components/zip/ic";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Earlier weekly threads", robots: { index: false } };

const KINDS = [["", "All"], ["mon", "Monday"], ["wed", "Ask an Advisor"], ["fri", "Wins and promotions"]] as const;

/** Update 75: every earlier Monday, Wednesday and Friday thread, and a search across their replies. */
export default async function ThreadArchive({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string }> }) {
  const sp = await searchParams;
  const kind = sp.kind === "mon" || sp.kind === "wed" || sp.kind === "fri" ? sp.kind : undefined;
  const q = (sp.q ?? "").slice(0, 80);
  const { supabase } = await getViewer();
  const { threads, matches } = await threadArchive(supabase, { kind, q });
  const stats = await threadStats(supabase, threads.map((t) => t.id));
  const title = new Map(threads.map((t) => [t.id, t]));
  const href = (k: string) => `/thread/archive?${new URLSearchParams({ ...(k ? { kind: k } : {}), ...(q ? { q } : {}) })}`;
  const week = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });

  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="ccpage">
          <Link className="ccback" href="/feed">← Back to feed</Link>
          <article className="cchead">
            <p className="cceye"><Ic n="clock" s={13} />This week on SMB Circle · archive</p>
            <h1>Earlier weekly threads</h1>
            <p>Search past Monday, Ask an Advisor and Friday threads before you post. Useful answers stay here.</p>
            <form className="ccsearch" action="/thread/archive" role="search">
              {kind && <input type="hidden" name="kind" value={kind} />}
              <label className="sr" htmlFor="arq">Search earlier threads</label>
              <input id="arq" name="q" type="search" defaultValue={q} placeholder="Search replies, for example HST or hiring" />
              <button type="submit" className="btn sm dark">Search</button>
            </form>
            <nav className="ccseg" aria-label="Which threads">
              {KINDS.map(([k, l]) => (
                <Link key={k} href={href(k)} aria-current={(kind ?? "") === k ? "page" : undefined}>{l}</Link>
              ))}
            </nav>
          </article>

          {q.length >= 2 && (
            <section aria-labelledby="arres">
              <h2 id="arres" className="ccarh">{matches.length ? `Replies that mention “${q}”` : `No replies mention “${q}” yet`}</h2>
              <ol className="ccreplies">
                {matches.map((m) => {
                  const t = title.get(m.thread_id);
                  return (
                    <li key={m.id} className="ccr">
                      <p className="small muted">{t ? `${t.title} · week of ${week(t.opens_at)}` : "Weekly thread"}{m.solved_at ? " · Solved" : ""}</p>
                      <p>{m.body.length > 280 ? `${m.body.slice(0, 280)}…` : m.body}</p>
                      <span className="small muted">{m.author?.full_name ?? "A member"} · {m.helpful} found this helpful</span>
                      <Link className="cclink" href={`/thread/${m.thread_id}`}>Open the thread</Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          <section aria-labelledby="arlist">
            <h2 id="arlist" className="ccarh">All weeks</h2>
            {threads.length === 0 ? (
              <div className="ccjoin"><span>No earlier threads yet.</span></div>
            ) : (
              <ol className="ccarlist">
                {threads.map((t) => {
                  const s = stats.get(t.id);
                  const open = new Date(t.closes_at).getTime() > Date.now();
                  return (
                    <li key={t.id}>
                      <Link href={`/thread/${t.id}`}>
                        <span className="small muted">{t.kind === "group" ? "Group check-in" : THREAD_DAYS[t.kind].day} · week of {week(t.opens_at)}{open ? " · open now" : ""}</span>
                        <b>{t.title}</b>
                        <span className="small muted">{s?.n ?? 0} {(s?.n ?? 0) === 1 ? "reply" : "replies"}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
