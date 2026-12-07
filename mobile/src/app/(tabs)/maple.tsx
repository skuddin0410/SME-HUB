import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ComponentRef, useCallback, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { MapleConsentBody } from "@/components/MapleConsent";
import { MapleMark } from "@/components/MapleMark";
import { TopBar } from "@/components/TopBar";
import { Avatar, Icon, type IconName, Pill, Row, SOFT, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { inLang } from "@/lib/messages-fr";
import { giveMapleConsent, hasMapleConsent } from "@/lib/maple-consent";
import { SITE_URL } from "@/lib/config";
import { toAppTarget } from "@/lib/links";
import { FONT, useColors } from "@/lib/theme";

/** **bold** inside Maple's paragraphs, as on the website. */
function Rich({ text, color }: { text: string; color: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <T style={{ color }}>
      {parts.map((p, i) => (p.startsWith("**") ? <T key={i} v="label" style={{ color, fontSize: 15 }}>{p.slice(2, -2)}</T> : p))}
    </T>
  );
}


/**
 * Maple, SMB Circle's AI assistant, in its own tab, in the app's new style: a hello card with this month's allowance,
 * four "What can I help with?" tiles, people Maple suggests, then the conversation as cards. The same Maple as on the website (maple-ask function, answer library,
 * monthly allowance by plan); always labelled AI, answers with sources, and points to members and SME Advisors who can help.
 */
export default function Maple() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [msgs, setMsgs] = useState<api.MapleMsg[] | null>(null);
  const [consent, setConsent] = useState<boolean | null>(null);   // asked once per phone before Maple is used
  const [left, setLeft] = useState<{ used: number; limit: number | null } | null>(null);
  const [meet, setMeet] = useState<Awaited<ReturnType<typeof api.matches>>>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const seq = useRef(0);

  // re-checked each time the tab opens, so withdrawing consent in Settings takes effect straight away
  useFocusEffect(useCallback(() => { if (me) hasMapleConsent(me.id).then(setConsent).catch(() => setConsent(false)); }, [me?.id]));
  useFocusEffect(useCallback(() => {
    if (!me) return;
    api.mapleHistory(me.id).then(setMsgs).catch(() => setMsgs([]));
    api.mapleLeft().then(setLeft).catch(() => {});
    api.matches().then((m) => setMeet(m.slice(0, 6))).catch(() => {});
  }, [me?.id]));

  const ask = async (text: string) => {
    if (consent !== true) return;   // nothing goes to the AI service before the member has agreed
    const question = text.replace(/\s+/g, " ").trim();
    if (question.length < 3 || busy) return;
    setErr(""); setQ(""); setBusy(true);
    const mine: api.MapleMsg = { id: `q${(seq.current += 1)}`, by: "me", t: question, at: new Date().toISOString() };
    setMsgs((m) => [...(m ?? []), mine]);
    try {
      const a = await api.askMaple(question);
      setMsgs((m) => [...(m ?? []), a]);
      api.mapleLeft().then(setLeft).catch(() => {});
    } catch (e) { setErr(inLang((e as Error).message, t.lang) || t("common.error")); }
    setBusy(false);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  };
  const act = (kind: string, arg: string) => {
    if (kind === "ask") return ask(arg);
    const target = toAppTarget(arg);
    if (target) router.push({ pathname: target.pathname as never, params: target.params });
    else if (/^https:\/\//.test(arg)) Linking.openURL(arg);
    else if (arg.startsWith("/")) WebBrowser.openBrowserAsync(SITE_URL + arg);   // Hub pages the app doesn't have yet (grants, tools, deadlines)
  };
  const rate = (m: api.MapleMsg, v: -1 | 1) => {
    const next = m.rating === v ? 0 : v;
    setMsgs((all) => (all ?? []).map((x) => (x.id === m.id ? { ...x, rating: next } : x)));
    api.rateMaple(m.id, next);
  };
  const remaining = left && left.limit != null ? Math.max(0, left.limit - left.used) : null;
  const allowance = remaining != null ? t("maple.left", { n: remaining, l: left!.limit! }) : left ? t("maple.unlimited") : t("maple.role");
  const empty = msgs !== null && msgs.length === 0;
  const first = me?.full_name.split(" ")[0] ?? "";
  const TILES: [IconName, "maple.s0" | "maple.s1" | "maple.s2" | "maple.s3", "maple.s0b" | "maple.s1b" | "maple.s2b" | "maple.s3b"][] = [
    ["cash-outline", "maple.s0", "maple.s0b"], ["calendar-outline", "maple.s1", "maple.s1b"], ["people-outline", "maple.s2", "maple.s2b"], ["pricetag-outline", "maple.s3", "maple.s3b"],
  ];
  const bar = remaining != null ? (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: c.card, overflow: "hidden" }}>
      <View style={{ width: `${Math.round((remaining / left!.limit!) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: c.blue }} />
    </View>
  ) : null;

  if (consent === false && me) {
    return (
      <View style={{ flex: 1, backgroundColor: c.sep }}>
        <TopBar />
        <MapleConsentBody me={me.id} onAgree={() => { giveMapleConsent(me.id).catch(() => {}); setConsent(true); }} onLater={() => router.navigate("/")} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <TopBar />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        {/* once a conversation starts: a slim bar saying who Maple is and what's left this month */}
        {!empty && msgs ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
            <MapleMark size={34} />
            <View style={{ flex: 1 }}>
              <Row gap={6}><T v="label" style={{ fontSize: 15 }}>{t("maple.title")}</T><Pill text="AI" bg={c.blueSoft} fg={c.blue} /></Row>
              <T v="small" style={{ fontSize: 12 }}>{allowance}</T>
            </View>
          </View>
        ) : null}

        <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 }} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => !empty && scroll.current?.scrollToEnd({ animated: false })}>
          {msgs === null ? <ActivityIndicator color={c.muted} /> : null}

          {empty ? (
            <>
              {/* hello */}
              <View style={{ backgroundColor: c.blueSoft, borderRadius: 28, padding: 20, gap: 12 }}>
                <Row gap={10}><MapleMark size={52} /><Pill text="AI" bg={c.card} fg={c.blue} /></Row>
                <View style={{ gap: 4 }}>
                  <T v="title" style={{ fontSize: 24 }}>{t("maple.hi", { name: first })}</T>
                  <T style={{ color: c.text }}>{t("maple.sub")}</T>
                </View>
                <View style={{ gap: 6 }}>
                  {bar}
                  <T v="small" style={{ fontSize: 12 }}>{allowance}</T>
                </View>
              </View>

              {/* what Maple can do, as four tiles */}
              <T v="h2" style={{ fontSize: 18, marginTop: 4 }}>{t("maple.canHelp")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
                {TILES.map(([icon, title, sub], i) => (
                  <Pressable key={title} onPress={() => ask(api.MAPLE_SUGGEST[i] ?? t(title))} accessibilityRole="button" accessibilityLabel={api.MAPLE_SUGGEST[i] ?? t(title)}
                    style={({ pressed }) => [{ width: "48.3%", backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 10, opacity: pressed ? 0.85 : 1 }, SOFT]}>
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.blueSoft, alignItems: "center", justifyContent: "center" }}>
                      <Icon name={icon} size={20} color={c.blue} />
                    </View>
                    <View>
                      <T v="label" style={{ fontSize: 14 }} lines={2}>{t(title)}</T>
                      <T v="small" style={{ fontSize: 12 }} lines={2}>{t(sub)}</T>
                    </View>
                  </Pressable>
                ))}
              </View>

              {/* people Maple suggests */}
              {meet.length ? (
                <View style={{ gap: 10, marginTop: 4 }}>
                  <View>
                    <T v="h2" style={{ fontSize: 18 }}>{t("maple.meet")}</T>
                    <T v="small">{t("maple.meetSub")}</T>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8, paddingEnd: 4 }} style={{ marginHorizontal: -16 }}
                    contentInset={{ left: 16 }}>
                    <View style={{ width: 4 }} />
                    {meet.map((m) => (
                      <Pressable key={m.member_id} onPress={() => router.push(`/members/${m.member_id}`)} accessibilityRole="link" accessibilityLabel={`${m.full_name}, ${m.headline}`}
                        style={({ pressed }) => [{ width: 220, backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 10, opacity: pressed ? 0.85 : 1 }, SOFT]}>
                        <Row>
                          <Avatar uri={m.avatar_url} name={m.full_name} size={46} />
                          <View style={{ flex: 1 }}><T v="label" lines={1}>{m.full_name}</T><T v="small" lines={1}>{m.location}</T></View>
                        </Row>
                        <T v="small" lines={2} style={{ color: c.text }}>{m.headline}</T>
                        {m.why[0] ? (
                          <View style={{ flexDirection: "row", gap: 6, backgroundColor: c.blueSoft, borderRadius: 12, padding: 8 }}>
                            <Icon name="sparkles" size={13} color={c.blue} />
                            <T v="small" lines={2} style={{ flex: 1, color: c.ink, fontSize: 12 }}>{m.why[0]}</T>
                          </View>
                        ) : null}
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
            </>
          ) : null}

          {(msgs ?? []).map((m) => m.by === "me" ? (
            <View key={m.id} style={{ alignSelf: "flex-end", maxWidth: "85%", backgroundColor: c.blue, borderRadius: 18, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 }}>
              <Text maxFontSizeMultiplier={2} style={{ fontFamily: FONT.body, fontSize: 15, lineHeight: 21, color: "#FFFFFF" }}>{m.t}</Text>
            </View>
          ) : (
            <View key={m.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <MapleMark size={30} />
                <View style={[{ flex: 1, backgroundColor: c.card, borderRadius: 20, borderTopLeftRadius: 6, padding: 14, gap: 10 }, SOFT]}>
                  <Row gap={6}><T v="label" style={{ fontSize: 13 }}>{t("maple.title")}</T><Pill text="AI" bg={c.blueSoft} fg={c.blue} /></Row>
                  {m.a?.lib ? (
                    <View style={{ flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "flex-start", backgroundColor: c.okBg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                      <Icon name="shield-checkmark" size={13} color={c.ok} /><T v="small" style={{ color: c.ok, fontSize: 12 }}>{t("maple.approved")}</T>
                    </View>
                  ) : null}
                  {(m.a?.t ?? [m.t]).map((p, i) => <Rich key={i} text={p} color={c.ink} />)}
                  {m.a?.people?.length ? (
                    <View style={{ backgroundColor: c.sep, borderRadius: 14, padding: 10, gap: 4 }}>
                      <T v="label" style={{ fontSize: 13 }}>{m.a.pro || m.a.people[0]?.advisor ? t("maple.advisors") : t("maple.helpers")}</T>
                      {m.a.people.map((p) => (
                        <Pressable key={p.id} onPress={() => router.push(`/members/${p.id}`)} accessibilityRole="link" accessibilityLabel={p.name}
                          style={{ flexDirection: "row", gap: 10, alignItems: "center", minHeight: 48 }}>
                          <Avatar uri={p.avatar} name={p.name} size={36} />
                          <View style={{ flex: 1 }}><T v="label" style={{ fontSize: 14 }}>{p.name}</T><T v="small" lines={1}>{p.sub}</T></View>
                          {p.advisor ? <Icon name="shield-checkmark" size={16} color={c.ok} /> : null}
                          <Icon name="chevron-forward" size={16} color={c.muted} />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  {m.a?.src?.length ? (
                    <View style={{ gap: 6 }}>
                      <T v="small" style={{ fontSize: 12 }}>{t("maple.sources")}</T>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        {m.a.src.map(([title, url]) => (
                          <Pressable key={url} onPress={() => Linking.openURL(url)} accessibilityRole="link"
                            style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, backgroundColor: c.sep, paddingHorizontal: 10, paddingVertical: 6, maxWidth: "100%" }}>
                            <Icon name="link" size={13} color={c.blue} /><T v="small" lines={1} style={{ color: c.blue, fontSize: 12, flexShrink: 1 }}>{title}</T>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  ) : null}
                  {m.a?.acts?.length || m.a?.limit ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {(m.a?.acts ?? []).map(([label, kind, arg]) => (
                        <Pressable key={label} onPress={() => act(kind, arg)} accessibilityRole="button"
                          style={({ pressed }) => ({ minHeight: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1.2, borderColor: c.blue, justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
                          <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: c.blue }}>{label}</Text>
                        </Pressable>
                      ))}
                      {m.a?.limit ? (
                        <Pressable onPress={() => router.push("/plans")} accessibilityRole="button"
                          style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: c.blue, justifyContent: "center" }}>
                          <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: "#FFFFFF" }}>{t("maple.plans")}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                  <View style={{ flexDirection: "row", gap: 16, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
                    <Pressable onPress={() => rate(m, 1)} accessibilityRole="button" accessibilityLabel={t("maple.helpful")} accessibilityState={{ selected: m.rating === 1 }} hitSlop={8}
                      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Icon name={m.rating === 1 ? "thumbs-up" : "thumbs-up-outline"} size={16} color={m.rating === 1 ? c.blue : c.muted} />
                      <T v="small" style={{ fontSize: 12, color: m.rating === 1 ? c.blue : c.muted }}>{t("maple.helpful")}</T>
                    </Pressable>
                    <Pressable onPress={() => rate(m, -1)} accessibilityRole="button" accessibilityLabel={t("maple.notHelpful")} accessibilityState={{ selected: m.rating === -1 }} hitSlop={8}>
                      <Icon name={m.rating === -1 ? "thumbs-down" : "thumbs-down-outline"} size={16} color={m.rating === -1 ? c.red : c.muted} />
                    </Pressable>
                  </View>
                </View>
              </View>
              {/* follow-up questions */}
              {m.a?.chips?.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingStart: 38 }}>
                  {m.a.chips.map((ch) => (
                    <Pressable key={ch} onPress={() => ask(ch)} accessibilityRole="button"
                      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, opacity: pressed ? 0.7 : 1 })}>
                      <Icon name="sparkles-outline" size={13} color={c.blue} />
                      <T v="small" style={{ color: c.ink, fontSize: 13 }}>{ch}</T>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ))}

          {busy ? (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <MapleMark size={30} />
              <View style={[{ flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 }, SOFT]}>
                <ActivityIndicator size="small" color={c.blue} /><T v="small">{t("maple.thinking")}</T>
              </View>
            </View>
          ) : null}
          {err ? <T v="small" style={{ color: c.red }}>{err}</T> : null}
          <T v="small" style={{ textAlign: "center", marginTop: 4, fontSize: 12 }}>{t("maple.note")}</T>
        </ScrollView>

        {/* ask */}
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: c.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, alignItems: "flex-end" }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.bubble, borderRadius: 22, paddingStart: 14, minHeight: 44 }}>
            <Icon name="sparkles-outline" size={18} color={c.blue} />
            <TextInput value={q} onChangeText={setQ} placeholder={t("maple.ask")} placeholderTextColor={c.muted} multiline maxLength={600} numberOfLines={Platform.OS === "web" ? 1 : undefined}
              accessibilityLabel={t("maple.ask")} onSubmitEditing={() => ask(q)}
              style={[{ flex: 1, maxHeight: 120, paddingEnd: 14, paddingVertical: 11, color: c.ink, fontFamily: FONT.body, fontSize: 15 },
                Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
          </View>
          <Pressable onPress={() => ask(q)} disabled={busy || q.trim().length < 3} accessibilityRole="button" accessibilityLabel={t("common.send")}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.blue, alignItems: "center", justifyContent: "center", opacity: busy || q.trim().length < 3 ? 0.45 : 1 }}>
            <Icon name="arrow-up" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
