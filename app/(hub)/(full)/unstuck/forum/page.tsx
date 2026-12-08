import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { TOPICS, isTopic, topicLabel, type TopicKey } from "@/lib/unstuck";
import { ago, fetchQuestions, myIndustry, peerDirectory, type QTab } from "@/lib/unstuck-server";
import { ZipAv } from "@/components/zip/bits";
import { AskBox } from "@/components/unstuck/ask-box";
import { Crumbs } from "@/components/zip/crumbs";

export const metadata = { title: "Forum · Get unstuck", description: "Questions from Canadian small business owners, answered by owners and SMB Circle Advisors." };

const TABS: [QTab, string][] = [["new", "Newest"], ["open", "Waiting for an answer"], ["answered", "Answered"]];

/** Update 77: the forum. The Hub's questions by topic, with search and the "before you post" check. */
export default async function ForumPage({ searchParams }: { searchParams: Promise<{ topic?: string; tab?: string; q?: string; ask?: string }> }) {
  const sp = await searchParams;
  const topic: TopicKey | null = isTopic(sp.topic) ? sp.topic : null;
  const tab: QTab = sp.tab === "open" || sp.tab === "answered" ? sp.tab : "new";
  const q = (sp.q ?? "").slice(0, 80);
  const { supabase, userId } = await getViewer();
  const [list, industry] = await Promise.all([fetchQuestions(supabase, { topic, tab, q }), myIndustry(supabase, userId)]);
  const owners = userId ? (await peerDirectory(supabase, topic)).sort((a, b) => Number(b.industry === industry) - Number(a.industry === industry)).slice(0, 3) : [];
  const href = (p: { topic?: string | null; tab?: string }) => {
    const u = new URLSearchParams();
    const t = p.topic === undefined ? topic : p.topic;
    if (t) u.set("topic", t);
    const tb = p.tab ?? tab;
    if (tb !== "new") u.set("tab", tb);
    if (q) u.set("q", q);
    return `/unstuck/forum${u.size ? `?${u}` : ""}`;
  };

  return (
    <div className="zip">
      <div className="wrap guwrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="pagehead row">
          <div className="stack">
            <Crumbs items={[["Get unstuck", "/unstuck"], ["Forum", topic ? "/unstuck/forum" : undefined], ...(topic ? [[topicLabel(topic)] as [string]] : [])]} />
            <h1>{topic ? topicLabel(topic) : "Forum"}</h1>
            <p className="muted">Questions from Canadian small business owners, answered by owners and SMB Circle Advisors.</p>
          </div>
          {userId ? <AskBox topic={topic} open={sp.ask === "1"} initial={q} /> : <Link className="btn" href="/auth/login?next=/unstuck/forum">Sign in to ask</Link>}
        </div>
        <form className="gusearch" action="/unstuck/forum" role="search">
          {topic && <input type="hidden" name="topic" value={topic} />}
          <label className="sr" htmlFor="gufq">Search questions</label>
          <input id="gufq" name="q" className="field" type="search" defaultValue={q} placeholder="Search questions, for example HST or first hire" />
          <button type="submit" className="btn ghost">Search</button>
        </form>
        <nav className="chips" aria-label="Topics">
          <Link className="chip" aria-pressed={!topic} href={href({ topic: null })}>All topics</Link>
          {TOPICS.map((t) => <Link key={t.key} className="chip" aria-pressed={topic === t.key} href={href({ topic: t.key })}>{t.label}</Link>)}
        </nav>
        <div className="gucols">
          <section className="gumain" aria-label="Questions">
            <nav className="chips" aria-label="Which questions">
              {TABS.map(([k, l]) => <Link key={k} className="chip" aria-pressed={tab === k} href={href({ tab: k })}>{l}</Link>)}
            </nav>
            {list.length ? (
              <ul className="gulist">
                {list.map((x) => (
                  <li key={x.id}>
                    <Link className="guq" href={`/posts/${x.id}`}>
                      <span className={`gun ${x.answered ? "ok" : x.answers ? "" : "wait"}`}><b>{x.answers}</b>{x.answered ? "answered" : x.answers === 1 ? "answer" : "answers"}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span className="t">{x.title}</span>
                        <span className="gumeta">
                          {x.topic && <span className="gutag">{topicLabel(x.topic)}</span>}
                          <span>{x.who} · {ago(x.createdAt)}</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="gulist guempty">
                <p><b>{q ? `No questions match “${q}” yet.` : "No questions here yet."}</b></p>
                <p>Ask it. Owners who answer in this topic get a notice.</p>
              </div>
            )}
          </section>
          <aside className="guside">
            {owners.length > 0 && (
              <div className="card">
                <h2>{industry ? `Owners who take calls in ${industry}` : "Owners who take calls"}</h2>
                {owners.map((o) => (
                  <div key={o.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <ZipAv name={o.name} src={o.avatar} size="s" />
                    <span style={{ flex: 1, minWidth: 0 }}><b className="small">{o.name}</b><br /><span className="small muted">{o.been || o.headline}</span></span>
                  </div>
                ))}
                <Link className="small" href={`/unstuck/owners${topic ? `?topic=${topic}` : ""}`}>See owners and open times</Link>
              </div>
            )}
            <div className="card">
              <h2>Forum rules in one line</h2>
              <p className="small muted">Be kind and specific. No selling in answers. Questions and answers are checked by the same content safety rules as the feed.</p>
              <Link className="small" href="/smb-advisor">Need professional advice? Book an SMB Circle Advisor</Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
