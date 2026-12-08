import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { TOPICS } from "@/lib/unstuck";
import { fetchQuestions, topicCounts, ago } from "@/lib/unstuck-server";
import { Ic } from "@/components/zip/ic";
import { Crumbs } from "@/components/zip/crumbs";

export const metadata = {
  title: "Get unstuck",
  description: "Stuck on something in your business? Ask the SMB Circle forum, talk to an owner who has been there, or book an SMB Circle Advisor.",
};

/** Update 77: one front door for help. Ask the forum, talk to an owner like you, or book an expert. */
export default async function UnstuckPage() {
  const { supabase } = await getViewer();
  const [counts, recent] = await Promise.all([topicCounts(supabase), fetchQuestions(supabase, { tab: "answered", limit: 5 })]);
  return (
    <div className="zip">
      <div className="wrap guwrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="pagehead">
          <Crumbs items={[["Get unstuck"]]} />
          <h1>Get unstuck</h1>
          <p className="muted">Stuck on something in your business? Ask the community, talk to an owner in your industry who has been there, or book a short session with an SMB Circle Advisor.</p>
        </div>
        <form className="gusearch" action="/unstuck/forum" role="search">
          <label className="sr" htmlFor="guq">What are you stuck on?</label>
          <input id="guq" name="q" className="field" placeholder="Describe what you're stuck on, for example pricing catering orders" maxLength={120} />
          <button type="submit" className="btn">Find help</button>
        </form>

        <section className="gupaths" aria-label="Three ways to get help">
          <Link className="gupath" href="/unstuck/forum">
            <Ic n="msg" s={26} />
            <h2>Ask the forum</h2>
            <p>Post your question in public. Owners and Advisors answer, you mark the one that helped, and it stays searchable for the next person.</p>
            <b className="go">Browse questions</b>
          </Link>
          <Link className="gupath main" href="/unstuck/owners">
            <Ic n="users" s={26} />
            <h2>Talk to an owner like you</h2>
            <p>Find an owner who has already solved this, pick an open time, and talk it through one-on-one. Free.</p>
            <b className="go">Find an owner</b>
          </Link>
          <Link className="gupath" href="/smb-advisor">
            <Ic n="spark" s={26} />
            <h2>Book an expert</h2>
            <p>A free consultation with a verified SMB Circle Advisor for tax, legal, financing and more.</p>
            <b className="go">See SMB Circle Advisors</b>
          </Link>
        </section>

        <section aria-labelledby="gutop" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 id="gutop" className="gush">Browse by topic</h2>
          <div className="gutopics">
            {TOPICS.map((t) => (
              <Link key={t.key} className="gutopic" href={`/unstuck/forum?topic=${t.key}`}>
                <b>{t.label}</b>
                <span>{t.blurb}</span>
                <span>{counts[t.key] === 1 ? "1 question" : `${counts[t.key] ?? 0} questions`}</span>
              </Link>
            ))}
          </div>
        </section>

        <div className="gucols">
          <section className="gumain" aria-labelledby="gurec">
            <h2 id="gurec" className="gush">Recently answered</h2>
            {recent.length ? (
              <ul className="gulist">
                {recent.map((q) => (
                  <li key={q.id}>
                    <Link className="guq" href={`/posts/${q.id}`}>
                      <span className="guok">Answered</span>
                      <span style={{ flex: 1 }}><span className="t">{q.title}</span><span className="gumeta">{q.answers === 1 ? "1 answer" : `${q.answers} answers`} · {ago(q.createdAt)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="gulist guempty">No answered questions yet. <Link href="/unstuck/forum">Be the first to ask.</Link></div>
            )}
          </section>
          <aside className="guside">
            <div className="gusteps">
              <h2>How an owner call works</h2>
              <ol>
                <li><b>Say what you&rsquo;re stuck on.</b> One or two lines is enough.</li>
                <li><b>Pick an owner and a time.</b> Owners in your field show first.</li>
                <li><b>Talk one-on-one.</b> Leave with two or three next steps.</li>
              </ol>
              <Link href="/unstuck/offer">Solved something before? Offer a few calls</Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
