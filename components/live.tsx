"use client";

import { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/components/toast";

/**
 * Live updates (migration 0082). One private channel per signed-in member (member:<id>) brings
 * notifications, messages and connection requests the moment they happen; the page's counts and
 * lists are then refreshed from the server, so they are always exactly right.
 * Posts on screen listen to their own channel (post:<id>) for reaction and comment counts.
 */
const NOTE_TEXT: Record<string, string> = {
  like: "reacted to your post",
  comment: "commented on your post",
  connection_request: "invited you to connect",
  connection_accepted: "accepted your invitation",
  mention: "mentioned you",
};

type Ctx = { client: SupabaseClient | null };
const LiveCtx = createContext<Ctx>({ client: null });

let shared: SupabaseClient | null = null;
const browser = () => (shared ??= createClient());
// private channels need the member's sign-in token first (once per page load)
let authed: Promise<void> | null = null;
const authReady = (c: SupabaseClient) => (authed ??= c.realtime.setAuth().catch(() => {}));

export function LiveProvider({ me, children }: { me: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);
  const client = me ? browser() : null;

  // many events close together make one refresh; a hidden tab refreshes when it's looked at again
  const timer = useRef<number | null>(null);
  const pending = useRef(false);
  const refresh = useCallback(() => {
    if (document.hidden) {
      pending.current = true;
      return;
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      router.refresh();
    }, 600);
  }, [router]);

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden && pending.current) {
        pending.current = false;
        refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  useEffect(() => {
    if (!client || !me) return;
    let channel: RealtimeChannel | null = null;
    let joined = false;
    let gone = false;
    const onMessages = () => pathRef.current.startsWith("/messages");
    void authReady(client).then(() => {
      if (gone) return;
      channel = client
        .channel(`member:${me}`, { config: { private: true } })
        .on("broadcast", { event: "note" }, ({ payload }) => {
          const p = payload as { type?: string; actor?: string; note?: string | null };
          const text = p.type === "deadline" ? `Reminder: ${p.note || "a deadline is coming up"}` : p.type === "group_question" ? p.note || "A question in your group is waiting for an answer" : p.type === "group" ? p.note || "An update about one of your groups" : p.type === "thread" ? p.note || "New replies in a weekly thread" : `${p.actor || "A member"} ${NOTE_TEXT[p.type ?? ""] ?? "sent you an update"}`;
          if (!pathRef.current.startsWith("/notifications")) toast(text);
          refresh();
        })
        .on("broadcast", { event: "message" }, ({ payload }) => {
          const p = payload as { name?: string };
          if (onMessages()) return; // the Messages page shows it live by itself
          toast(`New message from ${p.name || "a member"}`);
          refresh();
        })
        .on("broadcast", { event: "message_change" }, () => {
          if (!onMessages()) refresh();
        })
        .on("broadcast", { event: "note_change" }, () => refresh())
        .on("broadcast", { event: "request_change" }, () => refresh())
        .subscribe((status) => {
          // back after a dropped connection: catch up on anything missed
          if (status === "SUBSCRIBED") {
            if (joined) refresh();
            joined = true;
          }
        });
    });
    // a new sign-in token keeps the private channel open
    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && session?.access_token) void client.realtime.setAuth(session.access_token);
    });
    return () => {
      gone = true;
      sub.subscription.unsubscribe();
      if (channel) void client.removeChannel(channel);
    };
  }, [client, me, refresh]);

  return <LiveCtx.Provider value={{ client }}>{children}</LiveCtx.Provider>;
}

export type PostCounts = { counts: Record<string, number>; comments: number; kind: "reactions" | "comments" };

/**
 * A post's live reaction and comment counts, only while it is on screen (and 15 seconds after),
 * so a long feed never holds more than a few channels open.
 */
export function usePostLive(postId: string, el: React.RefObject<HTMLElement | null>, onCounts: (c: PostCounts) => void) {
  const { client } = useContext(LiveCtx);
  const cb = useRef(onCounts);
  useEffect(() => {
    cb.current = onCounts;
  }, [onCounts]);
  useEffect(() => {
    const node = el.current;
    if (!client || !postId || !node || typeof IntersectionObserver === "undefined") return;
    let channel: RealtimeChannel | null = null;
    let leave: number | null = null;
    let gone = false;
    const join = () => {
      if (leave) {
        window.clearTimeout(leave);
        leave = null;
      }
      if (channel) return;
      void authReady(client).then(() => {
        if (gone || channel) return;
        channel = client
          .channel(`post:${postId}`, { config: { private: true } })
          .on("broadcast", { event: "counts" }, ({ payload }) => cb.current(payload as PostCounts))
          .subscribe();
      });
    };
    const part = () => {
      if (leave || !channel) return;
      leave = window.setTimeout(() => {
        leave = null;
        if (channel) void client.removeChannel(channel);
        channel = null;
      }, 15_000);
    };
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? join() : part()), { rootMargin: "200px 0px" });
    io.observe(node);
    return () => {
      gone = true;
      io.disconnect();
      if (leave) window.clearTimeout(leave);
      if (channel) void client.removeChannel(channel);
    };
  }, [client, postId, el]);
}

/**
 * Calls `onNew` the moment any post is published (migration 0098, private channel "feed"). The message is empty:
 * the caller asks the server what is new for this member. Does nothing when live updates aren't available.
 */
export function useFeedLive(onNew: () => void, on = true) {
  const { client } = useContext(LiveCtx);
  const cb = useRef(onNew);
  useEffect(() => {
    cb.current = onNew;
  }, [onNew]);
  useEffect(() => {
    if (!client || !on) return;
    let channel: RealtimeChannel | null = null;
    let gone = false;
    void authReady(client).then(() => {
      if (gone) return;
      channel = client
        .channel("feed", { config: { private: true } })
        .on("broadcast", { event: "new_post" }, () => cb.current())
        .subscribe();
    });
    return () => {
      gone = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [client, on]);
}
