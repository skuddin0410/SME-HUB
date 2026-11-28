import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Share, StyleSheet, Text, View } from "react-native";
import { Avatar, Icon, type IconName, SOFT, T } from "./ui";
import * as api from "@/lib/api";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { toWebUrl } from "@/lib/links";
import { SITE_URL } from "@/lib/config";
import { markFeedChanged } from "@/lib/feed-signal";
import { blockFlow, reportFlow } from "@/lib/safety";
import { showMenu, showNotice } from "@/lib/sheet";
import { FONT, POST_TINT, RADIUS, useColors } from "@/lib/theme";

export type Relation = "connected" | "pending" | "following" | "self" | undefined;

/** One of the four buttons along the bottom of a post. */
function Action({ icon, label, on, color, onPress, a11y }: { icon: IconName; label: string; on?: boolean; color?: string; onPress: () => void; a11y?: string }) {
  const c = useColors();
  const fg = on ? (color ?? c.blue) : c.muted;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: Boolean(on) }} accessibilityLabel={a11y ?? label}
      style={({ pressed }) => ({ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52, gap: 3, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={20} color={fg} />
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 12, color: fg }}>{label}</Text>
    </Pressable>
  );
}

/** A poll, as on the website: tap an option to vote, then everyone's share shows as bars. */
function Poll({ p, me }: { p: api.Post; me: string | null }) {
  const c = useColors();
  const t = useT();
  const poll = Array.isArray(p.poll) ? p.poll[0] : p.poll;
  const [opts, setOpts] = useState(() => [...(p.poll_options ?? [])].sort((a, b) => a.position - b.position));
  const [mine, setMine] = useState<string | null>(null);
  const [now] = useState(() => Date.now());   // the time the post was shown, for "2d left"
  const hasPoll = Boolean(poll);
  useEffect(() => { if (me && hasPoll) api.myPollVote(p.id, me).then(setMine).catch(() => {}); }, [p.id, me, hasPoll]);
  if (!poll || !opts.length) return null;
  const open = new Date(poll.closes_at).getTime() > now;
  const total = opts.reduce((n, o) => n + o.votes, 0);
  const showResults = Boolean(mine) || !open;
  const vote = async (id: string) => {
    if (!me) return router.push("/sign-in");
    if (mine || !open) return;
    setMine(id); setOpts((all) => all.map((o) => (o.id === id ? { ...o, votes: o.votes + 1 } : o)));
    try { await api.votePoll(p.id, id, me); } catch { setMine(null); setOpts((all) => all.map((o) => (o.id === id ? { ...o, votes: o.votes - 1 } : o))); }
  };
  const left = Math.max(0, new Date(poll.closes_at).getTime() - now);
  const leftText = !open ? t("poll.closed") : left > 86400_000 ? t("poll.daysLeft", { n: Math.ceil(left / 86400_000) }) : t("poll.hoursLeft", { n: Math.max(1, Math.ceil(left / 3600_000)) });
  return (
    <View style={{ marginHorizontal: 14, marginBottom: 10, padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 10, gap: 8 }} accessibilityRole="radiogroup">
      {opts.map((o) => {
        const share = total ? Math.round((o.votes / total) * 100) : 0;
        const picked = mine === o.id;
        return showResults ? (
          <View key={o.id} accessible accessibilityLabel={`${o.label}, ${share}%`} style={{ minHeight: 36, borderRadius: 6, overflow: "hidden", justifyContent: "center" }}>
            <View style={{ position: "absolute", top: 0, bottom: 0, start: 0, width: `${share}%`, backgroundColor: picked ? c.okBg : c.bg }} />
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 6 }}>
              <Text maxFontSizeMultiplier={1.5} style={{ flex: 1, fontFamily: picked ? FONT.semi : FONT.body, fontSize: 14, color: c.ink }}>{o.label}{picked ? "  ✓" : ""}</Text>
              <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: c.ink }}>{share}%</Text>
            </View>
          </View>
        ) : (
          <Pressable key={o.id} onPress={() => vote(o.id)} accessibilityRole="radio" accessibilityLabel={o.label}
            style={({ pressed }) => ({ minHeight: 36, borderRadius: 18, borderWidth: 1.2, borderColor: c.blue, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 })}>
            <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: FONT.semi, fontSize: 14, color: c.blue }}>{o.label}</Text>
          </Pressable>
        );
      })}
      <T v="small" style={{ fontSize: 12 }}>{total === 1 ? t("poll.vote") : t("poll.votes", { n: total })} · {leftText}</T>
    </View>
  );
}

/**
 * `bleed` drops the side margin when the post sits inside a screen that already has padding.
 * A post laid out like the LinkedIn app: full width, photo or logo, name and headline, "+ Follow" or "Connect",
 * the text with "…see more", a full-width photo, the counts, then Like, Comment, Repost and Send.
 * When an owner posts for their business, the post says so clearly.
 */
export function PostCard({ p, me, liked, onChange, full, relation, bleed }:
  { p: api.Post; me: string | null; liked: boolean; onChange?: () => void; full?: boolean; relation?: Relation; bleed?: boolean }) {
  const c = useColors();
  const t = useT();
  const [on, setOn] = useState(liked);
  const [count, setCount] = useState(p.reactions?.[0]?.count ?? 0);
  const [reposted, setReposted] = useState(false);
  const [rel, setRel] = useState<Relation>(relation);
  const [open, setOpen] = useState(Boolean(full));
  const [gone, setGone] = useState(false);   // hidden straight away after you block its author
  const asBusiness = Boolean(p.business);
  const mine = Boolean(me && p.author?.id === me && !asBusiness);
  const name = p.is_anonymous ? (t.lang === "fr" ? "Membre anonyme" : "Anonymous member") : asBusiness ? p.business!.name : p.author?.full_name ?? "";
  const tint = p.kind ? POST_TINT[p.kind] : undefined;
  const comments = p.comments?.[0]?.count ?? 0;
  const reposts = (p.reposts?.[0]?.count ?? 0) + (reposted ? 1 : 0);
  const long = p.body.length > 170;
  const photo = p.image_url ?? p.images?.[0];
  // The whole photo at its own shape, like LinkedIn: very tall photos stop at 3:4, very wide at 1.91:1 (Update 50)
  const [ratio, setRatio] = useState(1.4);

  const toggle = async () => {
    if (!me) return router.push("/sign-in");
    const next = !on;
    setOn(next); setCount((n) => n + (next ? 1 : -1));   // shows at once, saves in the background
    try { await api.react(p.id, me, next); onChange?.(); } catch { setOn(!next); setCount((n) => n + (next ? -1 : 1)); }
  };
  const doRepost = async () => {
    if (!me) return router.push("/sign-in");
    if (reposted) return;
    setReposted(true);
    try { await api.repost(p.id, me); } catch { setReposted(false); }
  };
  const send = () => {
    const url = toWebUrl(`/posts/${p.id}`, SITE_URL);
    Share.share({ url, message: url }).catch(() => {});
  };
  const relate = async () => {
    if (!me) return router.push("/sign-in");
    if (asBusiness) { setRel("following"); try { await api.follow(p.business!.id, me, true); } catch { setRel(undefined); } return; }
    if (!p.author) return;
    setRel("pending");
    try {
      const r = await api.connect(me, p.author.id);
      if (r !== "ok") { setRel(undefined); showNotice(t(r === "off" ? "net.off" : "net.notAllowed")); }
    } catch { setRel(undefined); }
  };
  const author = p.author && !p.is_anonymous ? p.author : null;
  const more = () => showMenu([
    { label: t("post.send"), onPress: send },
    ...(me && !mine ? [{ label: t("safe.reportPost"), destructive: true, onPress: () => reportFlow(t, (r) => api.report(me, p.id, r)) }] : []),
    // an anonymous question can still be reported, but its author can't be blocked (they stay hidden)
    ...(me && author && author.id !== me ? [{ label: t("safe.block", { name: author.full_name }), destructive: true,
      onPress: () => blockFlow(t, me, { id: author.id, name: author.full_name }, () => { setGone(true); markFeedChanged(); }) }] : []),
  ]);
  const openAuthor = () => {
    if (p.is_anonymous) return;
    if (asBusiness) router.push(`/businesses/${p.business!.slug}`);
    else if (p.author) router.push(`/members/${p.author.id}`);
  };
  const showRelate = Boolean(me) && !mine && !p.is_anonymous && rel !== "connected" && rel !== "self";
  const relLabel = rel === "following" ? `✓ ${t("post.following")}` : rel === "pending" ? t("post.pending") : asBusiness ? `+ ${t("post.follow")}` : `+ ${t("post.connect")}`;
  const sub = asBusiness ? `${t("post.asBusiness")}${p.author && !p.is_anonymous ? ` · ${p.author.full_name}` : ""}` : p.author?.headline || "";

  if (gone) return null;
  return (
    <View style={[{ backgroundColor: c.card, paddingTop: 14, marginHorizontal: bleed ? 0 : 12, borderRadius: RADIUS.card, overflow: "hidden" }, SOFT]}>
      {/* who posted */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, paddingHorizontal: 14 }}>
        <Pressable onPress={openAuthor} accessibilityRole="link" accessibilityLabel={name} style={{ flexDirection: "row", gap: 10, flex: 1 }}>
          <Avatar uri={p.is_anonymous ? null : asBusiness ? p.business!.logo_url : p.author?.avatar_url} name={name} square={asBusiness} size={48} />
          <View style={{ flex: 1, paddingTop: 1 }}>
            <T v="label" lines={1} style={{ fontSize: 14 }}>{name}</T>
            {sub ? <T v="small" lines={1} style={{ fontSize: 12 }}>{sub}</T> : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 }}>
              <T v="small" style={{ fontSize: 12 }}>{ago(p.created_at, t.lang)}{p.group ? ` · ${p.group.name}` : ""} ·</T>
              <Icon name={p.group ? "people" : "earth"} size={12} color={c.muted} />
              {tint ? <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 11, color: tint[1], backgroundColor: tint[0], borderRadius: 4, paddingHorizontal: 5, marginStart: 4, overflow: "hidden" }}>
                {p.kind![0].toUpperCase() + p.kind!.slice(1)}</Text> : null}
            </View>
          </View>
        </Pressable>
        {showRelate ? (
          <Pressable onPress={relate} disabled={rel === "pending" || rel === "following"} accessibilityRole="button" accessibilityLabel={relLabel} hitSlop={8} style={{ paddingTop: 2 }}>
            <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 14, color: rel ? c.muted : c.blue }}>{relLabel}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={more} accessibilityRole="button" accessibilityLabel={t("common.moreOptions")} hitSlop={12} style={{ paddingTop: 1 }}>
          <Icon name="ellipsis-horizontal" color={c.muted} />
        </Pressable>
      </View>

      {/* the post */}
      <Pressable onPress={() => (full ? null : long && !open ? setOpen(true) : router.push(`/posts/${p.id}`))} accessibilityRole={full ? undefined : "button"}
        style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: photo ? 10 : 4 }}>
        {p.title ? <T v="h2" style={{ marginBottom: 4 }}>{p.title}</T> : null}
        <T lines={open ? undefined : 3} style={{ fontSize: 14, color: c.ink }}>{p.body}</T>
        {long && !open ? <T v="small" style={{ textAlign: "right", color: c.muted, fontFamily: FONT.semi }}>{t("post.seeMore")}</T> : null}
      </Pressable>
      <Poll p={p} me={me} />
      {photo ? (
        <Pressable onPress={() => !full && router.push(`/posts/${p.id}`)} disabled={full} accessible={false}>
          <Image source={{ uri: photo }} style={{ width: "100%", aspectRatio: ratio, backgroundColor: c.sep }} contentFit="contain"
            onLoad={(e) => { const { width, height } = e.source; if (width > 0 && height > 0) setRatio(Math.min(1.91, Math.max(0.75, width / height))); }}
            accessibilityLabel={t.lang === "fr" ? "Photo de la publication" : "Post photo"} />
        </Pressable>
      ) : null}

      {/* counts */}
      {count || comments || reposts ? (
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 8, gap: 6 }}>
          {count ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1 }}>
              <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" }}>
                <Icon name="thumbs-up" size={9} color="#FFFFFF" />
              </View>
              <T v="small" style={{ fontSize: 12 }}>{count}</T>
            </View>
          ) : <View style={{ flex: 1 }} />}
          <T v="small" style={{ fontSize: 12 }}>
            {[comments ? t("post.nComments", { n: comments }) : "", reposts ? t("post.nReposts", { n: reposts }) : ""].filter(Boolean).join(" · ")}
          </T>
        </View>
      ) : null}
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginHorizontal: 14 }} />

      {/* Like, Comment, Repost, Send */}
      <View style={{ flexDirection: "row", paddingHorizontal: 4 }}>
        <Action icon={on ? "thumbs-up" : "thumbs-up-outline"} label={t("post.like")} on={on} onPress={toggle} a11y={`${t("post.like")}, ${count}`} />
        <Action icon="chatbubble-ellipses-outline" label={t("post.comment")} onPress={() => router.push(`/posts/${p.id}`)} a11y={`${t("post.comment")}, ${comments}`} />
        <Action icon="repeat" label={t("post.repost")} on={reposted} color={c.ok} onPress={doRepost} a11y={reposted ? t("post.reposted") : t("post.repost")} />
        <Action icon="paper-plane-outline" label={t("post.send")} onPress={send} />
      </View>
    </View>
  );
}
