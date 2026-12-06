import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { TopBar } from "@/components/TopBar";
import { Avatar, Banner, Empty, Icon, type IconName, Loading, SegmentedControl, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { type StringKey } from "@/i18n/strings";
import { useT } from "@/lib/i18n";
import { toAppTarget } from "@/lib/links";
import { FONT, useColors } from "@/lib/theme";
import { setUnread } from "@/lib/unread";

type Filter = "all" | "unread" | "requests";
const KNOWN = new Set(["like", "comment", "connection_request", "connection_accepted", "sale_enquiry", "lead", "event", "group_question"]);
/** Updates from the Hub itself (events, deadlines, leads) show an icon tile instead of a person's photo. */
const SYSTEM = new Set(["event", "deadline", "lead", "course_feedback", "course_submission", "consult", "advisor_booking", "advisor_cancel", "match_booked"]);
const MARK: Record<string, [IconName, string]> = {
  like: ["thumbs-up", "#2563EB"], comment: ["chatbubble-ellipses", "#17552F"], connection_request: ["person-add", "#2563EB"],
  connection_accepted: ["people", "#2563EB"], sale_enquiry: ["storefront", "#D42A2A"], lead: ["storefront", "#D42A2A"],
  event: ["calendar", "#55237F"], group_question: ["help-circle", "#6B4300"],
};

/**
 * Notifications in the community-app style: All / Unread / Requests tabs, then one row per update with the person's
 * photo (or an icon tile for Hub updates like events), what happened, a preview, the time and a red dot while new. The same list as the website's bell.
 */
export default function Notifications() {
  const c = useColors();
  const t = useT();
  const { me } = useAuth();
  const [list, setList] = useState<api.Note[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [answered, setAnswered] = useState<Record<string, "yes" | "no">>({});
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!me) return;
    try {
      setList(await api.notifications(me.id)); setError(false);
      // seen: the red count clears, the tint stays until next time so you can still spot what's new
      setTimeout(() => { api.markNotificationsRead(me.id).catch(() => {}); setUnread({ notes: 0 }); }, 1200);
    } catch { setError(true); setList((x) => x ?? []); }
  }, [me?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = (n: api.Note) => {
    const target = n.href ? toAppTarget(n.href) : null;
    if (target) return router.push({ pathname: target.pathname as never, params: target.params });
    if (n.type === "lead") return router.push("/leads");
    if (n.post_id) return router.push(`/posts/${n.post_id}`);
    if (n.actor) router.push(`/members/${n.actor.id}`);
  };
  const answer = async (n: api.Note, yes: boolean) => {
    if (!me || !n.actor) return;
    setAnswered((a) => ({ ...a, [n.id]: yes ? "yes" : "no" }));
    try { if (yes) await api.acceptInvite(me.id, n.actor.id); else await api.ignoreInvite(me.id, n.actor.id); }
    catch { setAnswered((a) => { const x = { ...a }; delete x[n.id]; return x; }); }
  };

  const shown = (list ?? []).filter((n) => filter === "all" || (filter === "unread" ? !n.read_at : n.type === "connection_request"));
  const unread = (list ?? []).filter((n) => !n.read_at).length;
  const requests = (list ?? []).filter((n) => n.type === "connection_request" && !answered[n.id]).length;

  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <TopBar />
      <View style={{ padding: 14, backgroundColor: c.card }}>
        <SegmentedControl label={t("nt.title")} value={filter} onChange={setFilter}
          options={[["all", t("nt.all")], ["unread", t("nt.unread"), unread || undefined], ["requests", t("nt.mentions"), requests || undefined]]} />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(n) => n.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={error ? <View style={{ padding: 12 }}><Banner kind="warn" text={t("common.error")} /></View> : undefined}
        ListEmptyComponent={list === null ? <Loading /> : <View style={{ backgroundColor: c.card }}><Empty text={t("nt.none")} /></View>}
        ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />}
        renderItem={({ item: n }) => {
          const what = t(KNOWN.has(n.type) ? (`nt.${n.type}` as StringKey) : "nt.other");
          const mark = MARK[n.type];
          const done = answered[n.id];
          return (
            <Pressable onPress={() => open(n)} accessibilityRole="button" accessibilityLabel={`${n.actor?.full_name ?? ""} ${what}`}
              style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 14, paddingVertical: 14, backgroundColor: pressed ? c.bg : c.card })}>
              {SYSTEM.has(n.type) || !n.actor ? (
                <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: c.track, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={(mark?.[0] ?? "notifications") as IconName} size={22} color={c.ink} />
                </View>
              ) : (
                <View style={{ alignSelf: "flex-start" }}>
                  <Avatar uri={n.actor?.avatar_url} name={n.actor?.full_name} size={46} />
                  {mark ? (
                    <View style={{ position: "absolute", bottom: -2, end: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: mark[1],
                      borderWidth: 2, borderColor: c.card, alignItems: "center", justifyContent: "center" }}>
                      <Icon name={mark[0]} size={10} color="#FFFFFF" />
                    </View>
                  ) : null}
                </View>
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <Text maxFontSizeMultiplier={2} style={{ fontFamily: FONT.body, fontSize: 15, color: c.ink, lineHeight: 21 }}>
                  <Text style={{ fontFamily: FONT.semi }}>{n.actor?.full_name ?? "SMB Circle"}</Text> {what}
                </Text>
                {n.post?.body ? <T v="small" lines={2} style={{ fontSize: 13 }}>“{n.post.body}”</T> : null}
                <T v="small" style={{ fontSize: 12 }}>{ago(n.created_at, t.lang)}</T>
                {n.note ? <T v="small" style={{ fontSize: 13, color: c.blue, fontFamily: FONT.semi }}>{n.note}</T> : null}
                {n.type === "connection_request" ? (
                  done ? <T v="small" style={{ color: done === "yes" ? c.ok : c.muted }}>{done === "yes" ? `✓ ${t("net.accept")}` : t("net.ignore")}</T> : (
                    <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
                      <Pressable onPress={() => answer(n, false)} accessibilityRole="button" accessibilityLabel={t("net.ignore")}
                        style={{ minHeight: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: c.muted, justifyContent: "center" }}>
                        <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: c.muted }}>{t("net.ignore")}</Text>
                      </Pressable>
                      <Pressable onPress={() => answer(n, true)} accessibilityRole="button" accessibilityLabel={t("net.accept")}
                        style={{ minHeight: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: c.blue, justifyContent: "center" }}>
                        <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: c.blue }}>{t("net.accept")}</Text>
                      </Pressable>
                    </View>
                  )
                ) : null}
              </View>
              {!n.read_at ? <View accessibilityLabel={t("nt.unread")} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.red, marginTop: 7 }} /> : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}
