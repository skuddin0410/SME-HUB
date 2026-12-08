import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { advisorLibrary } from "@/lib/threads";
import { TOPICS, isTopic, topicLabel } from "@/lib/unstuck";
import { Ic } from "@/components/zip/ic";
import { ZipAv } from "@/components/zip/bits";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Advisor Knowledge Library", description: "Questions Canadian small-business owners asked, answered by Verified SMB Circle Advisors.", robots: { index: false } };

/**
 * Update 83 (product feedback round 4): the Advisor Knowledge Library. Every Ask an Advisor question that an SME
 * Advisor answered, searchable by words and filtered by topic, so members find an answer before asking again.
 */
export default async function AdvisorLibrary({ searchParams }: { searchParams: Promise<{ q?: string; topic?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const topic = isTopic(sp.topic) ? sp.topic : "";
  const { supabase } = await getViewer();
  const items = await advisorLibrary(supabase, { q, topic: topic || undefined, limit: 40 }).catch(() => []);
  const href = (t: string) => `/thread/library?${new URLSearchParams({ ...(t ? { topic: t } : {}), ...(q ? { q } : {}) })}`;
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="ccpage">
          <Link className="ccback" href="/thread/wed">← Ask an Advisor</Link>
          <article className="cchead">
            <p className="cceye"><Ic n="search" s={13} />Ask an Advisor · library</p>
            <h1>Advisor Knowledge Library</h1>
            <p>Questions members asked on Wednesdays, answered by Verified SMB Circle Advisors. Search before you ask: your answer may already be here.</p>
            <form className="ccsearch" action="/thread/library" role="search">
              {topic && <input type="hidden" name="topic" value={topic} />}
              <label className="sr" htmlFor="libq">Search the library</label>
              <input id="libq" name="q" type="search" defaultValue={q} placeholder="For example HST, hiring or a business loan" />
              <button type="submit" className="btn sm dark">Search</button>
            </form>
            <nav className="ccseg cclibtopics" aria-label="Topics">
              <Link href={href("")} aria-current={!topic ? "page" : undefined}>All topics</Link>
              {TOPICS.map((t) => <Link key={t.key} href={href(t.key)} aria-current={topic === t.key ? "page" : undefined}>{t.label}</Link>)}
            </nav>
          </article>
          <h2 className="ccarh">{items.length ? `${items.length} answered ${items.length === 1 ? "question" : "questions"}${q ? ` for “${q}”` : ""}` : q || topic ? "No answered questions match yet" : "No answered questions yet"}</h2>
          {items.length === 0 ? (
            <div className="ccjoin"><span>Can’t find it? <Link href="/thread/wed">Ask the Advisors this Wednesday</Link>.</span></div>
          ) : (
            <ol className="cclibl">
              {items.map((x) => (
                <li key={x.id} className="cclibi">
                  <p className="cclibq"><Link href={`/thread/${x.thread_id}#q-${x.id}`}>{x.question}</Link></p>
                  <p className="small muted">
                    Asked {day(x.asked)}
                    {x.topic && <> · <span className="tag">{topicLabel(x.topic)}</span></>}
                    {x.solved && <> · <span className="ccqst resolved">Resolved</span></>}
                  </p>
                  <div className="cclibans">
                    <ZipAv name={x.answer.advisor?.full_name || "Advisor"} src={x.answer.advisor?.avatar_url} size="s" />
                    <div>
                      {x.answer.advisor ? <Link className="namebtn" href={`/members/${x.answer.advisor.id}`}><b>{x.answer.advisor.full_name}</b></Link> : <b>An SMB Circle Advisor</b>}
                      <em className="ccad ccverified"><Ic n="check" s={10} />Verified SMB Circle Advisor</em>
                      {x.answer.field && <small className="ccadinfo">{x.answer.field}</small>}
                      <p>{x.answer.body.length > 420 ? `${x.answer.body.slice(0, 420)}…` : x.answer.body}</p>
                      {x.answer.advisor && <Link className="cclink" href={`/members/${x.answer.advisor.id}#consult`}>Book a consultation</Link>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
