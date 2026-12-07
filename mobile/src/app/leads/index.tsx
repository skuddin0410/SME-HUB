import { Stack, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Avatar, Banner, Empty, Icon, Loading, SOFT, T } from "@/components/ui";
import * as api from "@/lib/api";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { STATUS_TINT } from "@/lib/lead-status";
import { useOnline } from "@/lib/offline";
import { FONT, useColors } from "@/lib/theme";

type F = "all" | api.LeadStatus;

/**
 * My leads (the website's My leads): everyone who contacted your business through SMB Circle, newest first, with who is
 * still waiting for your reply. Filter by status; tap one to reply, update it, add a note or set a reminder.
 */
export default function Leads() {
  const t = useT();
  const c = useColors();
  const online = useOnline();
  const [list, setList] = useState<api.Lead[] | null>(null);
  const [f, setF] = useState<F>("all");
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try { setList(await api.leads()); setError(false); } catch { setError(true); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const count = (s: api.LeadStatus) => (list ?? []).filter((l) => l.status === s).length;
  const shown = (list ?? []).filter((l) => f === "all" || l.status === f);
  const chips: [F, string, number?][] = [["all", t("ld.all")], ["new", t("ld.new"), count("new")], ["quoted", t("ld.quoted"), count("quoted")], ["won", t("ld.won"), count("won")], ["lost", t("ld.lost"), count("lost")]];

  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <Stack.Screen options={{ title: t("ld.title") }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
          {chips.map(([k, label, n]) => {
            const on = k === f;
            return (
              <Pressable key={k} onPress={() => setF(k)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: on ? c.blue : c.card, borderWidth: 1, borderColor: on ? c.blue : c.line }}>
                <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: on ? "#FFFFFF" : c.muted }}>{label}</Text>
                {n ? <Text style={{ fontFamily: FONT.semi, fontSize: 12, color: on ? "#FFFFFF" : c.muted }}>{n}</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>
        {!online ? <Banner text={t("common.offline")} /> : error ? <Banner kind="warn" text={t("common.error")} action={{ label: t("common.retry"), onPress: load }} /> : null}
        {list === null && !error ? <Loading /> : list && !shown.length ? <Empty text={t("ld.none")} /> : shown.map((l) => {
          const waiting = l.status === "new" && !l.replied_at;
          const [bg, fg] = STATUS_TINT[l.status];
          return (
            <Pressable key={l.id} onPress={() => router.push(`/leads/${l.id}`)} accessibilityRole="button"
              accessibilityLabel={`${l.contact?.full_name ?? ""}, ${t(`ld.${l.status}` as const)}${waiting ? `, ${t("ld.waiting")}` : ""}`}
              style={({ pressed }) => [{ backgroundColor: c.card, borderRadius: 18, padding: 14, gap: 8, opacity: pressed ? 0.9 : 1 }, SOFT]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar uri={l.contact?.avatar_url} name={l.contact?.full_name ?? ""} size={46} />
                <View style={{ flex: 1 }}>
                  <T v="label" style={{ fontSize: 15 }} lines={1}>{l.contact?.full_name ?? "SMB Circle member"}</T>
                  <T v="small" lines={1}>{[t(`ld.s.${l.source}` as const), l.contact?.location, ago(l.last_contact_at, t.lang)].filter(Boolean).join(" · ")}</T>
                </View>
                <View style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ fontFamily: FONT.semi, fontSize: 12, color: fg }}>{t(`ld.${l.status}` as const)}</Text></View>
              </View>
              {l.need ? <T style={{ color: c.ink }} lines={2}>{l.need}</T> : null}
              {waiting ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.red }} />
                  <T v="small" style={{ color: c.red, fontFamily: FONT.semi }}>{t("ld.waiting")}</T>
                </View>
              ) : null}
            </Pressable>
          );
        })}
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
          <Icon name="lock-closed-outline" size={13} color={c.muted} /><T v="small" style={{ fontSize: 12 }}>{t("ld.private")}</T>
        </View>
      </ScrollView>
    </View>
  );
}
