import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Avatar, Banner, Empty, Loading, SegmentedControl, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { FONT, useColors } from "@/lib/theme";

type Conv = Awaited<ReturnType<typeof api.conversations>>[number];

/** Direct messages (the same conversations as on the website) and enquiries sent to businesses. */
export default function Messages() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ with?: string }>();
  const [tab, setTab] = useState<"people" | "biz">("people");
  const [convs, setConvs] = useState<Conv[] | null>(null);
  const [inq, setInq] = useState<api.Inquiry[]>([]);
  const [error, setError] = useState(false);

  // /messages?with=<member> from a link or a push opens that conversation
  useEffect(() => { if (params.with) router.push(`/messages/${params.with}`); }, [params.with]);

  const load = useCallback(async () => {
    if (!me) return;
    try {
      const [c, i] = await Promise.all([api.conversations(me.id), api.myInquiries(me.id)]);
      setConvs(c); setInq(i); setError(false);
    } catch { setError(true); setConvs((x) => x ?? []); }
  }, [me?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  // new messages arrive live
  useEffect(() => {
    if (!me) return;
    const ch = supabase.channel(`inbox-${me.id}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient_id=eq.${me.id}` }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [me?.id, load]);

  const unread = (convs ?? []).reduce((n, x) => n + (x.last.unread ? 1 : 0), 0);
  const Row = ({ photo, name, line, at, count, square, onPress }: { photo: string | null | undefined; name: string; line: string; at: string; count?: number; square?: boolean; onPress: () => void }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}, ${line}`}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: pressed ? c.bg : c.card })}>
      <Avatar uri={photo} name={name} size={50} square={square} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T v="label" style={{ flex: 1, fontSize: 15 }} lines={1}>{name}</T>
          <T v="small" style={{ fontSize: 12, color: count ? c.blue : c.muted }}>{at}</T>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T v="small" lines={1} style={{ flex: 1, fontSize: 14, color: count ? c.ink : c.muted, fontFamily: count ? FONT.semi : FONT.body }}>{line}</T>
          {count ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.blue, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
            <Text style={{ fontFamily: FONT.semi, fontSize: 11, color: "#FFFFFF" }}>{count}</Text></View> : null}
        </View>
      </View>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <View style={{ padding: 14, backgroundColor: c.card }}>
        <SegmentedControl label={t("msg.title")} value={tab} onChange={setTab}
          options={[["people", t("discover.people"), unread || undefined], ["biz", t("biz.inquiries"), inq.filter((q) => q.status === "answered").length || undefined]]} />
      </View>
      {error ? <View style={{ padding: 12 }}><Banner kind="warn" text={t("common.error")} /></View> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {convs === null ? <Loading /> : null}
        <View style={{ backgroundColor: c.card }}>
          {tab === "people" ? (
            convs && !convs.length ? <Empty text={t("msg.none")} /> : convs?.map((x, i) => (
              <View key={x.with.id} style={{ borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line, marginStart: i ? 76 : 0 }}>
                <View style={{ marginStart: i ? -76 : 0 }}>
                  <Row photo={x.with.avatar_url} name={x.with.full_name || "SMB Circle member"} at={ago(x.last.created_at, t.lang)} count={x.last.unread || undefined}
                    line={`${x.last.sender_id === me?.id ? `${t("msg.you")}: ` : ""}${x.last.body}`} onPress={() => router.push(`/messages/${x.with.id}`)} />
                </View>
              </View>
            ))
          ) : !inq.length ? <Empty text={t("msg.none")} /> : inq.map((q) => (
            <Row key={q.id} photo={q.company?.logo_url} name={q.company?.name ?? ""} square line={q.status} at={ago(q.last_at, t.lang)}
              onPress={() => router.push({ pathname: "/businesses/messages", params: { i: q.id } })} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
