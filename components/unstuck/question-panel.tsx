import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openSlots, topicLabel } from "@/lib/unstuck";
import { peerDirectory } from "@/lib/unstuck-server";
import { ZipAv } from "@/components/zip/bits";
import { BookPeer } from "@/components/unstuck/book-peer";
import { AcceptPick } from "@/components/unstuck/accept-pick";

type Ans = { id: string; body: string; author: { id: string; full_name: string | null; avatar_url: string | null } | null };

/**
 * Update 77: under a question. The answer that helped, the asker's "This helped" choice, and a way to book a call
 * with someone who answered and offers owner calls. Only added to question posts; the post and its comments are unchanged.
 */
export async function QuestionPanel({ supabase, postId, userId }: { supabase: SupabaseClient; postId: string; userId: string | null }) {
  const [{ data: p }, { data: cs }] = await Promise.all([
    supabase.from("posts").select("kind, topic, answer_id, author_id").eq("id", postId).maybeSingle(),
    supabase.from("comments").select("id, body, author:profiles!comments_author_id_fkey(id, full_name, avatar_url)").eq("post_id", postId).is("parent_id", null).order("created_at").limit(100),
  ]);
  const post = p as { kind: string; topic: string | null; answer_id: string | null; author_id: string | null } | null;
  if (!post || post.kind !== "question") return null;
  const answers = ((cs ?? []) as unknown as Ans[]);
  const accepted = answers.find((a) => a.id === post.answer_id) ?? null;
  let asker = !!userId && post.author_id === userId;
  if (userId && !post.author_id) {
    const { data } = await supabase.rpc("my_anon_posts", { p_ids: [postId] });
    asker = ((data ?? []) as string[]).includes(postId);
  }
  const answerers = new Set(answers.map((a) => a.author?.id).filter(Boolean) as string[]);
  const peers = userId && answerers.size ? (await peerDirectory(supabase, null)).filter((x) => answerers.has(x.id)).slice(0, 3) : [];

  if (!accepted && !asker && !peers.length && !post.topic) return null;
  return (
    <section className="zip" aria-label="About this question" style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
      {post.topic && <p className="small"><Link className="gutag" href={`/unstuck/forum?topic=${post.topic}`}>{topicLabel(post.topic)}</Link> <Link href="/unstuck/forum" className="muted">More questions in the forum</Link></p>}
      {accepted && (
        <div className="guaccept">
          <span className="guok" style={{ alignSelf: "flex-start" }}>The answer that helped</span>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <ZipAv name={accepted.author?.full_name ?? "A member"} src={accepted.author?.avatar_url} size="s" />
            <b>{accepted.author?.full_name ?? "A member"}</b>
          </div>
          <p style={{ whiteSpace: "pre-wrap" }}>{accepted.body}</p>
        </div>
      )}
      {asker && answers.length > 0 && (
        <AcceptPick postId={postId} current={post.answer_id} answers={answers.filter((a) => a.author?.id !== userId).map((a) => ({ id: a.id, name: a.author?.full_name ?? "A member", text: a.body.slice(0, 140) }))} />
      )}
      {peers.length > 0 && (
        <div className="card">
          <h2>Still stuck? Talk it through</h2>
          <p className="small muted">{peers.length === 1 ? "Someone who answered offers" : "People who answered offer"} free owner calls.</p>
          {peers.map((x) => (
            <div key={x.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <ZipAv name={x.name} src={x.avatar} size="s" />
                <span><b>{x.name}</b><br /><span className="small muted">{x.been || x.headline}</span></span>
              </div>
              <BookPeer peer={{ id: x.id, name: x.name, len: x.len }} slots={openSlots(x)} postId={postId} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
