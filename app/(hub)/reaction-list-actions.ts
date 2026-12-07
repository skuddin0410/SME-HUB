"use server";

import { getLinks, getViewer, type LinkState } from "@/lib/hub";
import { REACTION_KINDS, type ReactionKind } from "@/lib/reactions";

/** Round 3 (item 5): who reacted to a post, and (Update 78) who reposted it, for signed-in members only. */
export type Reactor = { id: string; name: string; avatar: string | null; headline: string | null; business: string | null; kind: ReactionKind; link: LinkState; me: boolean };

const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type Reposter = Omit<Reactor, "kind">;

export async function whoReacted(postId: string, limit = 200): Promise<{ ok: true; list: Reactor[]; reposts: Reposter[] } | { ok: false; error: string }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { ok: false, error: "Sign in to see who reacted." };
  if (!isId(postId)) return { ok: false, error: "This post is no longer available." };
  const n = Math.max(1, Math.min(200, Math.floor(limit)));
  const { data, error } = await supabase
    .from("reactions")
    .select("user_id, kind, created_at, who:profiles!reactions_user_id_fkey(id, full_name, avatar_url, headline)")
    .eq("post_id", postId)
    .order("created_at", { ascending: false })
    .limit(n);
  if (error) return { ok: false, error: "Could not load who reacted. Try again." };
  // Update 78: who reposted it, in the same window (a missing answer just leaves that tab out)
  const rp = await supabase
    .from("reposts")
    .select("user_id, created_at, who:profiles!reposts_user_id_fkey(id, full_name, avatar_url, headline)")
    .eq("post_id", postId)
    .order("created_at", { ascending: false })
    .limit(n);
  type Row = { user_id: string; kind: string; who: { id: string; full_name: string | null; avatar_url: string | null; headline: string | null } | null };
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.who);
  const reps = ((rp.error ? [] : rp.data ?? []) as unknown as Omit<Row, "kind">[]).filter((r) => r.who);
  const ids = [...new Set([...rows.map((r) => r.user_id), ...reps.map((r) => r.user_id)])];
  const [links, biz] = await Promise.all([
    getLinks(),
    ids.length
      ? supabase.from("companies").select("owner_id, name").in("owner_id", ids).eq("status", "published").limit(400)
      : Promise.resolve({ data: [] as { owner_id: string; name: string }[] }),
  ]);
  const bizOf = new Map<string, string>();
  for (const b of (biz.data ?? []) as { owner_id: string; name: string }[]) if (!bizOf.has(b.owner_id)) bizOf.set(b.owner_id, b.name);
  const person = (r: Omit<Row, "kind">): Reposter => ({
    id: r.user_id,
    name: r.who!.full_name || "SMB Circle member",
    avatar: r.who!.avatar_url,
    headline: r.who!.headline,
    business: bizOf.get(r.user_id) ?? null,
    link: links.get(r.user_id) ?? "none",
    me: r.user_id === userId,
  });
  return {
    ok: true,
    reposts: reps.map(person),
    list: rows.map((r) => ({
      id: r.user_id,
      name: r.who!.full_name || "SMB Circle member",
      avatar: r.who!.avatar_url,
      headline: r.who!.headline,
      business: bizOf.get(r.user_id) ?? null,
      kind: (REACTION_KINDS as readonly string[]).includes(r.kind) ? (r.kind as ReactionKind) : "like",
      link: links.get(r.user_id) ?? "none",
      me: r.user_id === userId,
    })),
  };
}
