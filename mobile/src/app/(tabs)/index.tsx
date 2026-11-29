import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { EventPoster } from "@/components/EventCard";
import { PostCard, type Relation } from "@/components/PostCard";
import { StoriesRow } from "@/components/StoriesRow";
import { TopBar } from "@/components/TopBar";
import { Avatar, Banner, Empty, Loading, SegmentedControl, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { takeFeedChanged } from "@/lib/feed-signal";
import { useT } from "@/lib/i18n";
import { useOnline } from "@/lib/offline";
import { FONT, useColors } from "@/lib/theme";

/**
 * Home, laid out like the Commi kit SK chose: a greeting, then Trending (the feed, with Stories on top),
 * Following (people and businesses you follow, with Unfollow) and Events (big photo cards with Join now).
 */
export default function Home() {
  const c = useColors();
  const t = useT();
  const { me } = useAuth();
  const online = useOnline();
  const [posts, setPosts] = useState<api.Post[] | null>(null);
  const [stories, setStories] = useState<api.Story[]>([]);
  const [events, setEvents] = useState<api.HubEvent[]>([]);
  const [now] = useState(() => Date.now());
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(true);
  const [rel, setRel] = useState<{ people: Record<string, "connected" | "pending">; biz: string[] }>({ people: {}, biz: [] });
  const [tab, setTab] = useState<"trending" | "following" | "events">("trending");
  const [followed, setFollowed] = useState<api.Followed[] | null>(null);
  const [dropped, setDropped] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setError(false);
    try {
      const [p, s, ev] = await Promise.all([api.feed(), api.stories().catch(() => []), api.events(20).catch(() => [])]);
      setPosts(p); setStories(s); setEvents(ev); setMore(p.length === 20);
      if (me) {
        setLiked(await api.myReactions(p.map((x) => x.id), me.id));
        api.relations(me.id).then(setRel).catch(() => {});
      }
    } catch { setError(true); setPosts((x) => x ?? []); }
  }, [me?.id]);
  useFocusEffect(useCallback(() => { if (!posts || takeFeedChanged()) load(); }, [load, posts]));

  const next = async () => {
    if (!posts?.length || !more) return;
    const last = posts[posts.length - 1];
    const p = await api.feed({ created_at: last.created_at, id: last.id }).catch(() => []);
    setMore(p.length === 20);
    setPosts([...posts, ...p.filter((x) => !posts.some((y) => y.id === x.id))]);
    if (me) { const l = await api.myReactions(p.map((x) => x.id), me.id); setLiked(new Set([...liked, ...l])); }
  };

  const pickTab = (k: typeof tab) => {
    setTab(k);
    if (k === "following" && me && !followed) api.following(me.id).then(setFollowed).catch(() => setFollowed([]));
  };
  // Unfollow / Follow again, right in the list (the row stays so a mistake is one tap to undo)
  const toggleFollow = async (f: api.Followed) => {
    if (!me) return;
    const off = !dropped.has(f.id);
    setDropped((d) => { const x = new Set(d); if (off) x.add(f.id); else x.delete(f.id); return x; });
    try {
      if (f.kind === "person") await api.followMember(me.id, f.id, !off); else await api.follow(f.id, me.id, !off);
    } catch { setDropped((d) => { const x = new Set(d); if (off) x.delete(f.id); else x.add(f.id); return x; }); }
  };

  const relationOf = (p: api.Post): Relation =>
    p.business ? (rel.biz.includes(p.business.id) ? "following" : undefined) : p.author ? (p.author.id === me?.id ? "self" : rel.people[p.author.id]) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <TopBar />
      <FlatList
        data={tab === "trending" ? posts ?? [] : []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        onEndReached={tab === "trending" ? next : undefined}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={
          <View style={{ marginBottom: 12, gap: 12 }}>
            {/* greeting and the three tabs, as in the Commi kit */}
            <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 14 }}>
              <View>
                <T style={{ fontSize: 17, color: c.muted }}>{t("hm.hello", { name: me?.full_name.split(" ")[0] ?? "" })}</T>
                <T v="title" style={{ fontSize: 24 }}>{t("hm.how")}</T>
              </View>
              <SegmentedControl label={t("tab.home")} value={tab} onChange={pickTab}
                options={[["trending", t("hm.trending")], ["following", t("hm.following")], ["events", t("hm.events")]]} />
            </View>
            {!online ? <View style={{ paddingHorizontal: 12 }}><Banner text={t("common.offline")} /></View> : null}
            {error && online ? <View style={{ paddingHorizontal: 12 }}><Banner kind="warn" text={t("common.error")} /></View> : null}
            {tab === "trending" ? <View style={{ backgroundColor: c.card }}><StoriesRow stories={stories} signedIn={!!me} /></View> : null}
          </View>
        }
        ListFooterComponent={
          tab === "following" ? (
            followed === null ? <Loading /> : !followed.length ? (
              <View style={{ marginHorizontal: 12 }}>
                <Empty text={t("hm.noFollowing")} action={<Pressable onPress={() => router.push("/network")} accessibilityRole="link"><T v="label" style={{ color: c.blue }}>{t("hm.findPeople")}</T></Pressable>} />
              </View>
            ) : (
              <View style={{ paddingHorizontal: 16, gap: 18 }}>
                {followed.map((f) => {
                  const off = dropped.has(f.id);
                  return (
                    <View key={`${f.kind}-${f.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                      <Pressable onPress={() => router.push(f.kind === "person" ? `/members/${f.id}` : `/businesses/${f.slug}`)} accessibilityRole="link" accessibilityLabel={`${f.name}, ${f.sub}`}
                        style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
                        <Avatar uri={f.photo} name={f.name} size={50} square />
                        <View style={{ flex: 1 }}>
                          <T v="label" style={{ fontSize: 16 }} lines={1}>{f.name}</T>
                          <T v="small" lines={1}>{f.sub}</T>
                        </View>
                      </Pressable>
                      <Pressable onPress={() => toggleFollow(f)} accessibilityRole="button" accessibilityLabel={`${off ? t("hm.follow") : t("hm.unfollow")} ${f.name}`}
                        style={({ pressed }) => ({ minHeight: 32, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: off ? c.blue : c.muted,
                          backgroundColor: off ? c.blue : "transparent", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
                        <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: off ? "#FFFFFF" : c.muted }}>{off ? t("hm.follow") : t("hm.unfollow")}</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )
          ) : tab === "events" ? (
            !events.length ? <Empty text={t("common.empty")} /> : (
              <View style={{ paddingHorizontal: 16, gap: 14 }}>
                {events.map((e) => <EventPoster key={e.id} e={e} now={now} />)}
                <Pressable onPress={() => router.push("/events")} accessibilityRole="link" style={{ alignSelf: "center", padding: 8 }}>
                  <T v="label" style={{ color: c.blue }}>{t("common.seeAll")}</T>
                </Pressable>
              </View>
            )
          ) : undefined
        }
        renderItem={({ item }) => <PostCard key={`${item.id}-${relationOf(item) ?? ""}`} p={item} me={me?.id ?? null} liked={liked.has(item.id)} relation={relationOf(item)} />}
        ListEmptyComponent={tab !== "trending" ? undefined : posts ? <Empty text={t("home.empty")} /> : <Loading />}
      />
    </View>
  );
}
