"use server";

import { fetchPosts, getViewer } from "@/lib/hub";
import { getHubSettings } from "@/lib/zip/settings-load";
import { getMyTags, aliasesOf, getTagRules } from "@/lib/zip/hashtags-server";
import { extractTags } from "@/lib/zip/hashtags";
import { KINDS } from "@/lib/demo";

/**
 * The "↑ 3 new posts" pill: how many posts the member would see at the top of this feed view that arrived after
 * the newest one on their screen. Same rules as the feed itself (row rules, Show and kind filters); their own
 * posts don't count. Returns at most 20 (the pill then says "20+").
 */
export async function newPostsSince(since: string, view: { kind?: string; scope?: string }): Promise<{ count: number }> {
  const { supabase, userId } = await getViewer();
  if (!userId || !since || Number.isNaN(Date.parse(since))) return { count: 0 };
  const kind = view.kind && view.kind in KINDS ? view.kind : undefined;
  const scope = ["mine", "reacted", "groups", "conn", "follow", "tags"].includes(view.scope ?? "") ? view.scope : undefined;
  if (scope === "mine") return { count: 0 };
  const fs = await getHubSettings("feed");
  if (!fs.refresh) return { count: 0 };
  let tags: string[] | undefined;
  let followed: string[] = [];
  const tr = scope === "tags" ? await getTagRules() : null;
  if (scope === "tags" && tr) {
    followed = await getMyTags(supabase, userId);
    tags = followed.flatMap((t) => aliasesOf(t, tr.merge));
    if (!tags.length) return { count: 0 };
  }
  try {
    const posts = await fetchPosts(supabase, userId, {
      after: new Date(since).toISOString(),
      kind,
      reactedBy: scope === "reacted" ? userId : undefined,
      groupsOnly: scope === "groups",
      connectionsOnly: scope === "conn",
      followingOnly: scope === "follow",
      relevant: !!fs.relevant && !scope && !kind,
      tags,
      limit: 21,
    });
    const shown = scope === "tags" && tr ? posts.filter((p) => extractTags(p.body, tr).some((t) => followed.includes(t))) : posts;
    return { count: Math.min(21, shown.filter((p) => p.author?.id !== userId && !p.anon?.mine).length) };
  } catch {
    return { count: 0 };
  }
}
