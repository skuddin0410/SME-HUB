import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Banner, Empty, Icon, Loading, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { blockFlow, reportFlow } from "@/lib/safety";
import { showMenu } from "@/lib/sheet";
import { supabase } from "@/lib/supabase";
import { FONT, useColors } from "@/lib/theme";

/** One conversation, live. The database's message rules (who may message whom, blocks) apply as on the website. */
export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [other, setOther] = useState<api.Person | null | undefined>(undefined);
  const [msgs, setMsgs] = useState<api.Msg[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<FlatList<api.Msg>>(null);

  const load = async () => {
    if (!me) return;
    const m = await api.thread(me.id, id).catch(() => []);
    setMsgs(m);
    api.markRead(me.id, id);
  };
  useEffect(() => {
    api.person(id).then(setOther).catch(() => setOther(null));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
    load();
    if (!me) return;
    const ch = supabase.channel(`dm-${me.id}-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient_id=eq.${me.id}` },
        (p) => { if ((p.new as api.Msg).sender_id === id) load(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, me?.id]);

  const send = async () => {
    if (!me || !text.trim()) return;
    setBusy(true); setError("");
    try { await api.sendMessage(me.id, id, text); setText(""); await load(); }
    catch (e) { setError((e as Error).message || t("common.error")); }
    setBusy(false);
  };

  if (other === null) return <SafeAreaView style={{ flex: 1, backgroundColor: c.card }}><Empty text={t("common.notAvailable")} /></SafeAreaView>;
  const time = (iso: string) => new Date(iso).toLocaleTimeString(t.lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit" });
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.card }} keyboardVerticalOffset={90}>
      <Stack.Screen options={{
        headerRight: () => me && other ? (
          <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={t("safe.reportMessage")} style={{ paddingHorizontal: 6 }} onPress={() => {
            const theirs = (msgs ?? []).filter((m) => m.sender_id === other.id).slice(-5).map((m) => m.body).join("\n---\n");
            showMenu([
              { label: t("safe.reportMessage"), destructive: true, onPress: () => reportFlow(t, (r) => api.reportMember(me.id, other.id, r, { kind: "message", body: theirs })) },
              { label: t("safe.block", { name: other.full_name }), destructive: true, onPress: () => blockFlow(t, me.id, { id: other.id, name: other.full_name }, () => router.back()) },
            ], other.full_name);
          }}>
            <Icon name="ellipsis-horizontal" size={22} color={c.ink} />
          </Pressable>
        ) : null,
        headerTitle: () => (
          <Pressable onPress={() => other && router.push(`/members/${other.id}`)} accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar uri={other?.avatar_url} name={other?.full_name} size={36} />
            <View>
              <T v="label" style={{ fontSize: 15 }} lines={1}>{other?.full_name ?? ""}</T>
              {other?.headline ? <T v="small" style={{ fontSize: 12 }} lines={1}>{other.headline}</T> : null}
            </View>
          </Pressable>
        ),
      }} />
      {msgs === null ? <Loading /> : (
        <FlatList ref={list} data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16, gap: 6 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Empty text={t("msg.none")} />}
          renderItem={({ item: m, index }) => {
            const mine = m.sender_id === me?.id;
            const prev = msgs[index - 1];
            // the time shows above a message when it starts a new group (another person, or 10+ minutes later)
            const showTime = !prev || prev.sender_id !== m.sender_id || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 600_000;
            return (
              <View style={{ gap: 6, marginTop: showTime && index ? 8 : 0 }}>
                {showTime ? <T v="small" style={{ fontSize: 11, textAlign: mine ? "right" : "left", marginStart: mine ? 0 : 44 }}>{time(m.created_at)}</T> : null}
                <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%" }}>
                  {!mine ? (showTime ? <Avatar uri={other?.avatar_url} name={other?.full_name} size={36} /> : <View style={{ width: 36 }} />) : null}
                  <View accessible accessibilityLabel={`${mine ? t("msg.you") : other?.full_name}: ${m.body}, ${ago(m.created_at, t.lang)}`}
                    style={{ backgroundColor: mine ? c.blue : c.bubble, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
                      borderBottomRightRadius: mine ? 4 : 14, borderTopLeftRadius: mine ? 14 : 4, flexShrink: 1 }}>
                    <Text maxFontSizeMultiplier={2} style={{ fontFamily: FONT.body, fontSize: 15, lineHeight: 21, color: mine ? "#FFFFFF" : c.ink }}>{m.body}</Text>
                  </View>
                </View>
              </View>
            );
          }} />
      )}
      {error ? <View style={{ paddingHorizontal: 16 }}><Banner kind="warn" text={error} /></View> : null}
      <SafeAreaView edges={["bottom"]} style={{ flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.card, alignItems: "flex-end" }}>
        <TextInput value={text} onChangeText={setText} placeholder={t("msg.write")} placeholderTextColor={c.muted} multiline numberOfLines={Platform.OS === "web" ? 1 : undefined} accessibilityLabel={t("msg.write")}
          style={[{ flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 11,
            color: c.ink, fontFamily: FONT.body, fontSize: 15, backgroundColor: c.bubble }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
        <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel={t("common.send")}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.blue, alignItems: "center", justifyContent: "center", opacity: busy || !text.trim() ? 0.45 : 1 }}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="send" size={19} color="#FFFFFF" />}
        </Pressable>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}
