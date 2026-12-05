"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/hub";
import { isUuid } from "@/lib/cms-format";

/** Like or unlike a comment. Liking again later never earns its author a second point (the database keeps one per liker). */
export async function toggleCommentLike(commentId: string, liked: boolean): Promise<{ error?: string }> {
  if (!isUuid(commentId)) return { error: "That comment is gone." };
  const { supabase, userId } = await requireUser();
  const { error } = liked
    ? await supabase.from("comment_reactions").delete().eq("comment_id", commentId).eq("user_id", userId)
    : await supabase.from("comment_reactions").upsert({ comment_id: commentId, user_id: userId }, { onConflict: "comment_id,user_id", ignoreDuplicates: true });
  return error ? { error: "Couldn’t save your like. Try again." } : {};
}

/** "Hide my ranking": off the leaderboard, progress still visible to me. */
export async function setHideRanking(hide: boolean): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("rec_set_hide_ranking", { p_hide: hide });
  revalidatePath("/leaderboard"); revalidatePath("/rewards");
  return error ? { error: "Couldn’t save that. Try again." } : {};
}
