import { CameraView, useCameraPermissions } from "expo-camera";
import { useKeepAwake } from "expo-keep-awake";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BusinessCard, QR } from "@/components/BusinessCard";
import { Banner, Icon, type IconName, Loading, SOFT, SegmentedControl, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CARD_FIELDS, CARD_STYLES, STYLE_KEYS, cardUrl, handleFromScan, type CardData, type CardField, type CardSettings } from "@/lib/card";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { inLang } from "@/lib/messages-fr";
import { showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

const FIELD_ICON: Record<CardField, IconName> = { title: "briefcase-outline", business: "storefront-outline", city: "location-outline", phone: "call-outline", email: "mail-outline", website: "globe-outline" };

/** The big QR, full screen, for someone to scan at a booth or a meeting. The screen stays on while it shows. */
function ShowToScan({ d, onClose }: { d: CardData; onClose: () => void }) {
  useKeepAwake();
  const t = useT();
  const c = useColors();
  const { width } = useWindowDimensions();
  const size = Math.min(300, width - 80);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: "#FFFFFF", zIndex: 20 }]} accessibilityViewIsModal>
      <SafeAreaView style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 24 }}>
        <T v="title" style={{ color: "#0F172A", textAlign: "center" }}>{d.name}</T>
        {d.business || d.title ? <T style={{ color: "#475569", textAlign: "center", marginTop: -12 }}>{[d.title, d.business].filter(Boolean).join(" · ")}</T> : null}
        <View style={{ padding: 16, borderRadius: 24, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2E8F0" }}>
          <QR value={cardUrl(d.handle, SITE_URL, "qr")} size={size} />
        </View>
        <T v="label" style={{ color: "#0F172A", fontSize: 16 }}>{t("bc.scanMe")}</T>
        <Pressable onPress={onClose} accessibilityRole="button" style={{ minHeight: 46, paddingHorizontal: 32, borderRadius: 23, backgroundColor: c.blue, justifyContent: "center" }}>
          <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: "#FFFFFF" }}>{t("bc.close")}</Text>
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

/** The camera, reading QR codes. Only SMB Circle card links open; anything else gets a short message. */
function Scanner() {
  const t = useT();
  const c = useColors();
  const [perm, ask] = useCameraPermissions();
  const busy = useRef(false);
  const onScan = ({ data }: { data: string }) => {
    if (busy.current) return;
    busy.current = true;
    const h = handleFromScan(data, SITE_URL);
    if (h) router.push(`/c/${h}`); else showNotice(t("bc.notHub"));
    setTimeout(() => { busy.current = false; }, 2000);
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ height: 380, borderRadius: 28, overflow: "hidden", backgroundColor: "#0B0E13" }}>
        {perm?.granted ? (
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScan} />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 24 }}>
            <Icon name="camera-outline" size={40} color="#FFFFFF" />
            <Text style={{ fontFamily: FONT.body, fontSize: 15, color: "#FFFFFF", textAlign: "center" }}>{t("bc.camNeeded")}</Text>
            <Pressable onPress={ask} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 22, borderRadius: 22, backgroundColor: c.blue, justifyContent: "center" }}>
              <Text style={{ fontFamily: FONT.semi, fontSize: 15, color: "#FFFFFF" }}>{t("bc.allow")}</Text>
            </Pressable>
          </View>
        )}
        {/* the square to line the code up in */}
        {perm?.granted ? <View pointerEvents="none" style={{ position: "absolute", top: 70, left: "50%", marginLeft: -120, width: 240, height: 240, borderRadius: 28, borderWidth: 3, borderColor: "rgba(255,255,255,0.9)" }} /> : null}
      </View>
      <T v="small" style={{ textAlign: "center" }}>{t("bc.scanHint")}</T>
      {api.DEMO ? (
        <View style={{ gap: 8 }}>
          <T v="small">{t("bc.samples")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {["priya-raman", "sara-haddad", "kwame-asante", "isabelle-gagnon"].map((h) => (
              <Pressable key={h} onPress={() => router.push(`/c/${h}`)} accessibilityRole="link"
                style={{ borderRadius: 16, borderWidth: 1, borderColor: c.blue, paddingHorizontal: 12, paddingVertical: 7 }}>
                <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: c.blue }}>{h.replace(/-/g, " ").replace(/\b\w/g, (x) => x.toUpperCase())}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Business card (the website's My business card, in the app): show your card for someone to scan, share its link,
 * choose the style and what it shows, and scan other members' cards with the camera.
 */
export default function Card() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<"mine" | "scan">(params.tab === "scan" ? "scan" : "mine");
  const [card, setCard] = useState<api.MyCard | null>(null);
  const [error, setError] = useState("");
  const [big, setBig] = useState(false);
  const [own, setOwn] = useState<Record<"title" | "phone" | "email" | "website", string>>({ title: "", phone: "", email: "", website: "" });

  useFocusEffect(useCallback(() => {
    if (!me) return;
    api.myCard(me.id).then((x) => {
      setCard(x);
      if (x.settings) setOwn({ title: x.settings.title ?? "", phone: x.settings.phone ?? "", email: x.settings.email ?? "", website: x.settings.website ?? "" });
    }).catch(() => setError(t("common.error")));
  }, [me?.id]));

  const save = async (patch: Partial<CardSettings>) => {
    if (!me || !card?.settings) return;
    const before = card.settings;
    setCard({ ...card, settings: { ...before, ...patch } });   // shows at once, saves in the background
    const bad = await api.saveCard(me.id, patch).catch(() => t("common.error"));
    if (bad) { setCard((x) => (x ? { ...x, settings: before } : x)); showNotice(inLang(bad, t.lang)); }
  };

  const s = card?.settings;
  const value = (k: CardField): string => {
    if (!card) return "";
    if (k === "title" || k === "phone" || k === "email" || k === "website") return (s?.[k] ?? "") || card.profile[k];
    return card.profile[k];
  };
  const data: CardData | null = card?.handle && s ? {
    handle: card.handle, name: card.profile.name, avatar: card.profile.avatar, style: s.style,
    ...Object.fromEntries(CARD_FIELDS.filter((k) => s[`show_${k}`] && value(k)).map((k) => [k, value(k)])),
  } : null;
  const scale = Math.min(1.12, (width - 40) / 300);

  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <Stack.Screen options={{ title: t("bc.title") }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <SegmentedControl label={t("bc.title")} value={tab} onChange={setTab} options={[["mine", t("bc.mine")], ["scan", t("bc.scan")]]} />
        {error ? <Banner kind="warn" text={error} /> : null}

        {tab === "scan" ? <Scanner /> : !card ? <Loading /> : !data ? <Banner text={t("bc.almost")} /> : (
          <>
            <View style={{ alignItems: "center", opacity: s?.active ? 1 : 0.45 }}><BusinessCard d={data} scale={scale} /></View>
            {!s?.active ? <Banner kind="warn" text={t("bc.activeOff")} /> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable onPress={() => setBig(true)} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, minHeight: 46, borderRadius: 23, backgroundColor: c.blue, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
                <Icon name="qr-code" size={18} color="#FFFFFF" /><Text style={{ fontFamily: FONT.semi, fontSize: 15, color: "#FFFFFF" }}>{t("bc.show")}</Text>
              </Pressable>
              <Pressable onPress={() => Share.share({ url: cardUrl(data.handle, SITE_URL, "link"), message: `${data.name} · SMB Circle: ${cardUrl(data.handle, SITE_URL, "link")}` }).catch(() => {})} accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, minHeight: 46, borderRadius: 23, borderWidth: 1.2, borderColor: c.blue, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
                <Icon name="share-outline" size={18} color={c.blue} /><Text style={{ fontFamily: FONT.semi, fontSize: 15, color: c.blue }}>{t("bc.share")}</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" }}>
              <Icon name="stats-chart" size={14} color={c.muted} />
              <T v="small">{t("bc.stats", { o: card.stats.opens, s: card.stats.saves })}</T>
            </View>

            {/* style */}
            <View style={[{ backgroundColor: c.card, borderRadius: 20, padding: 16, gap: 12 }, SOFT]}>
              <T v="label" style={{ fontSize: 15 }}>{t("bc.style")}</T>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                {STYLE_KEYS.map((k) => {
                  const th = CARD_STYLES[k];
                  const on = s?.style === k;
                  return (
                    <Pressable key={k} onPress={() => save({ style: k })} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={th.n} style={{ alignItems: "center", gap: 6 }}>
                      <View style={{ width: 54, height: 76, borderRadius: 8, backgroundColor: th.g || th.bg, borderWidth: on ? 3 : 1, borderColor: on ? c.blue : c.line, overflow: "hidden", alignItems: "center", paddingTop: 10 }}>
                        {th.stripe ? <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, backgroundColor: th.acc }} /> : null}
                        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: th.ring }} />
                        <View style={{ width: 30, height: 4, borderRadius: 2, backgroundColor: th.ink, marginTop: 6, opacity: 0.8 }} />
                        <View style={{ width: 20, height: 20, backgroundColor: th.qrbg === th.bg ? th.ink : "#FFFFFF", marginTop: "auto", marginBottom: 8, opacity: 0.85 }} />
                      </View>
                      <T v="small" style={{ fontSize: 12, color: on ? c.blue : c.muted, fontFamily: FONT.semi }}>{th.n}</T>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* what shows */}
            <View style={[{ backgroundColor: c.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8 }, SOFT]}>
              <T v="label" style={{ fontSize: 15, paddingVertical: 8 }}>{t("bc.shows")}</T>
              {CARD_FIELDS.map((k, i) => (
                <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line }}>
                  <Icon name={FIELD_ICON[k]} size={20} color={c.muted} />
                  <View style={{ flex: 1 }}>
                    <T v="label" style={{ fontSize: 14 }}>{t(`bc.f.${k}` as const)}</T>
                    <T v="small" lines={1} style={{ fontSize: 12 }}>{value(k) || t("bc.notSet")}</T>
                  </View>
                  <Switch value={Boolean(s?.[`show_${k}`])} onValueChange={(v) => save({ [`show_${k}`]: v } as Partial<CardSettings>)} accessibilityLabel={t(`bc.f.${k}` as const)}
                    trackColor={{ true: c.blue, false: c.line }} thumbColor="#FFFFFF" />
                </View>
              ))}
            </View>

            {/* card-only values */}
            <View style={[{ backgroundColor: c.card, borderRadius: 20, padding: 16, gap: 10 }, SOFT]}>
              <View><T v="label" style={{ fontSize: 15 }}>{t("bc.own")}</T><T v="small">{t("bc.ownHint")}</T></View>
              {(["title", "phone", "email", "website"] as const).map((k) => (
                <View key={k} style={{ gap: 4 }}>
                  <T v="small" style={{ fontSize: 12 }}>{t(`bc.f.${k}` as const)}</T>
                  <TextInput value={own[k]} onChangeText={(v) => setOwn({ ...own, [k]: v })} onEndEditing={() => own[k] !== (s?.[k] ?? "") && save({ [k]: own[k] })}
                    onBlur={() => own[k] !== (s?.[k] ?? "") && save({ [k]: own[k] })} placeholder={card.profile[k] || t("bc.notSet")} placeholderTextColor={c.muted}
                    keyboardType={k === "phone" ? "phone-pad" : k === "email" ? "email-address" : k === "website" ? "url" : "default"} autoCapitalize={k === "title" ? "sentences" : "none"}
                    accessibilityLabel={t(`bc.f.${k}` as const)}
                    style={[{ minHeight: 42, borderRadius: 10, paddingHorizontal: 12, backgroundColor: c.bubble, color: c.ink, fontFamily: FONT.body, fontSize: 15 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
                </View>
              ))}
            </View>

            {/* switches */}
            <View style={[{ backgroundColor: c.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 6 }, SOFT]}>
              {([["searchable", "bc.searchable"], ["active", "bc.active"]] as const).map(([k, label], i) => (
                <View key={k} style={{ flexDirection: "row", alignItems: "center", minHeight: 52, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line }}>
                  <T v="label" style={{ flex: 1, fontSize: 14 }}>{t(label)}</T>
                  <Switch value={Boolean(s?.[k])} onValueChange={(v) => save({ [k]: v })} accessibilityLabel={t(label)} trackColor={{ true: c.blue, false: c.line }} thumbColor="#FFFFFF" />
                </View>
              ))}
            </View>
            <T v="small" style={{ textAlign: "center", fontSize: 12 }}>{t("bc.qrOnly")}</T>
          </>
        )}
      </ScrollView>
      {big && data ? <ShowToScan d={data} onClose={() => setBig(false)} /> : null}
    </View>
  );
}
