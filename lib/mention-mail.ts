import "server-only";
import { courseMail, memberEmail, siteUrl } from "@/lib/courses-mail";
import { emailImage } from "@/lib/email/render";
import { serviceClient } from "@/lib/supabase/service";

/**
 * Dec 4: the "You were mentioned" email. The database decides who is told (migration 0121: they can open the post,
 * allow tags, haven't blocked the writer); this sends the email to the people it just told, unless they turned off
 * Settings › Notifications › Mentions, and at most one mention email per person an hour. Never throws.
 */
export async function emailMentions(actorId: string, postId: string, where: "post" | "comment", text: string, since: string) {
  const db = serviceClient();
  if (!db) return;
  try {
    const { data: told } = await db.from("notifications").select("user_id").eq("type", "mention").eq("actor_id", actorId).eq("post_id", postId).gte("created_at", since);
    const ids = [...new Set(((told ?? []) as { user_id: string }[]).map((r) => r.user_id))].slice(0, 10);
    if (!ids.length) return;
    const [{ data: settings }, { data: me }] = await Promise.all([
      db.from("member_settings").select("member_id, alert_mentions").in("member_id", ids),
      db.from("profiles").select("full_name, avatar_url").eq("id", actorId).maybeSingle(),
    ]);
    const off = new Set(((settings ?? []) as { member_id: string; alert_mentions: boolean }[]).filter((s) => s.alert_mentions === false).map((s) => s.member_id));
    const name = ((me as { full_name?: string } | null)?.full_name ?? "").trim() || "A member";
    const site = siteUrl();
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const snippet = text.replace(/\s+/g, " ").trim();
    await Promise.all(
      ids.filter((id) => !off.has(id)).map(async (id) => {
        // at most once an hour: skip if this person already had another mention in the last hour
        const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", id).eq("type", "mention").gte("created_at", hourAgo);
        if ((count ?? 0) > 1) return;
        await courseMail("mention", await memberEmail(id), {
          mentioner_name: name,
          mentioner_first: name.split(/\s+/)[0],
          mentioner_photo_url: emailImage(site, (me as { avatar_url?: string | null } | null)?.avatar_url) ?? `${site}/icon.png`,
          mention_where: where === "comment" ? "a comment" : "a post",
          mention_text: snippet.length > 280 ? `${snippet.slice(0, 279)}…` : snippet,
          mention_url: `${site}/posts/${postId}`,
          unsubscribe_url: `${site}/settings?s=notif`,
        }, `mention-${postId}-${id}-${since}`);
      }),
    );
  } catch (e) {
    console.error("mention email:", (e as Error).message);
  }
}
