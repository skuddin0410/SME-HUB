import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Avatar, Card, Empty, Field, LoadFailed, Loading, Screen, SegmentedControl, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { FONT, useColors } from "@/lib/theme";

type Tab = "connections" | "following";

/** My Network → Connections and Businesses I follow: the real lists, the same ones as the website's My connections page. */
export default function Connections() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "following" ? "following" : "connections");
  const [people, setPeople] = useState<api.NetPerson[] | null>(null);
  const [biz, setBiz] = useState<api.Followed[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");

  const load = useCallback(() => {
    if (!me) return;
    setFailed(false);
    Promise.all([api.myConnections(me.id), api.following(me.id)])
      .then(([p, f]) => { setPeople(p); setBiz(f.filter((x) => x.kind === "business")); })
      .catch(() => setFailed(true));
  }, [me?.id]);
  useFocusEffect(load);

  const needle = q.trim().toLowerCase();
  const match = (name: string, sub?: string | null) => !needle || name.toLowerCase().includes(needle) || (sub ?? "").toLowerCase().includes(needle);
  const list = tab === "connections"
    ? (people ?? []).filter((p) => match(p.full_name, p.headline)).map((p) => ({ id: p.id, name: p.full_name, sub: p.headline ?? "", photo: p.avatar_url, square: false, go: () => router.push(`/members/${p.id}`), msg: () => router.push(`/messages/${p.id}`) }))
    : (biz ?? []).filter((b) => match(b.name, b.sub)).map((b) => ({ id: b.id, name: b.name, sub: b.sub, photo: b.photo, square: true, go: () => router.push(`/businesses/${b.slug ?? b.id}`), msg: undefined as undefined | (() => void) }));
  const loaded = people !== null && biz !== null;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: tab === "connections" ? t("net.connections") : t("net.following") }} />
      <View style={{ gap: 12 }}>
        <SegmentedControl<Tab> value={tab} onChange={setTab} label={t("net.manage")}
          options={[["connections", t("net.connections")], ["following", t("net.following")]]} />
        {failed && !loaded ? <LoadFailed onRetry={load} pad={false} /> : !loaded ? <Loading /> : (
          <>
            {(tab === "connections" ? people!.length : biz!.length) > 8 ? <Field label={t("net.searchList")} placeholder={t("net.searchList")} value={q} onChange={setQ} /> : null}
            {!list.length ? <Empty text={needle ? t("common.empty") : tab === "connections" ? t("net.noConnections") : t("net.noFollowing")} /> : (
              <Card>
                {list.map((x) => (
                  <View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60 }}>
                    <Pressable onPress={x.go} accessibilityRole="link" accessibilityLabel={x.name} style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                      <Avatar uri={x.photo} name={x.name} size={44} square={x.square} />
                      <View style={{ flex: 1 }}><T v="label" lines={1}>{x.name}</T>{x.sub ? <T v="small" lines={1}>{x.sub}</T> : null}</View>
                    </Pressable>
                    {x.msg ? (
                      <Pressable onPress={x.msg} accessibilityRole="button" accessibilityLabel={`${t("pr.message")} ${x.name}`}
                        style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1.2, borderColor: c.blue, justifyContent: "center" }}>
                        <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: c.blue }}>{t("pr.message")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
              </Card>
            )}
          </>
        )}
      </View>
    </Screen>
  );
}
