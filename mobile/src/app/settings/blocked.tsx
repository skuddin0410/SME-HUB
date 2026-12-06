import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Avatar, Banner, Card, Empty, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

/** The members you've blocked, with Unblock (the same list as the website's Blocked members page). */
export default function Blocked() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [list, setList] = useState<Awaited<ReturnType<typeof api.blockedMembers>> | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => { if (me) api.blockedMembers(me.id).then((x) => { setList(x); setError(false); }).catch(() => setError(true)); }, [me?.id]);
  useFocusEffect(load);
  const unblock = async (id: string, name: string) => {
    if (!me) return;
    try { await api.unblockMember(me.id, id); setList((x) => (x ?? []).filter((b) => b.blocked_id !== id)); showNotice(t("safe.unblocked", { name })); }
    catch { showNotice(t("common.error")); }
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("safe.blockedList") }} />
      {error ? <Banner kind="warn" text={t("common.error")} /> : list === null ? <Loading /> : !list.length ? <Empty text={t("safe.noneBlocked")} /> : (
        <Card>
          {list.map((b) => (
            <View key={b.blocked_id} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 }}>
              <Avatar uri={b.who?.avatar_url} name={b.who?.full_name} size={40} />
              <View style={{ flex: 1 }}><T v="label">{b.who?.full_name ?? "SMB Circle member"}</T>{b.who?.headline ? <T v="small" lines={1}>{b.who.headline}</T> : null}</View>
              <Pressable onPress={() => unblock(b.blocked_id, b.who?.full_name ?? "")} accessibilityRole="button" accessibilityLabel={`${t("safe.unblock")} ${b.who?.full_name ?? ""}`}
                style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1.2, borderColor: c.muted, justifyContent: "center" }}>
                <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: c.muted }}>{t("safe.unblock")}</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
