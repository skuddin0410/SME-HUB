import { pageMeta, snippet } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { fetchPosts, getViewer } from "@/lib/hub";
import { PostCard } from "@/components/hub";
import { QuestionPanel } from "@/components/unstuck/question-panel";
import { HelpStatus } from "@/components/maple/help-status";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { title: "Post not found" };
  const viewer = await getViewer();
  const [post] = await fetchPosts(viewer.supabase, viewer.userId, { postId: id });
  if (!post) return { title: "Post not found" };
  return pageMeta({
    title: `${post.author.full_name || "A member"} on SMB Circle: ${snippet(post.body, 60)}`,
    description: post.body,
    path: `/posts/${id}`,
    image: post.image_url,
    type: "article",
    index: post.visibility === "public",
  });
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const viewer = await getViewer();
  const [post] = await fetchPosts(viewer.supabase, viewer.userId, { postId: id });
  if (!post) notFound();
  // Update 83: a help request asked through Maple carries a status
  const { data: req } = post.kind === "question" ? await viewer.supabase.from("help_requests").select("user_id, status").eq("post_id", post.id).maybeSingle() : { data: null };
  const help = req as { user_id: string; status: string } | null;

  return (
    <>
      <h1 className="sr-only">Post</h1>
      <Link href="/feed" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to feed
      </Link>
      {help && <HelpStatus postId={post.id} status={help.status} mine={help.user_id === viewer.userId} />}
      <PostCard post={post} viewer={viewer} startOpen />
      {post.kind === "question" && <QuestionPanel supabase={viewer.supabase} postId={post.id} userId={viewer.userId} />}
    </>
  );
}
