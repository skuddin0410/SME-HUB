import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { BusinessCard } from "@/components/BusinessCard";
import { Avatar, Banner, Empty, Icon, type IconName, Loading, SOFT, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { saveContact } from "@/lib/save-contact";
import { showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

function Action({ icon, label, onPress, solid }: { icon: IconName; label: string; onPress: () => void; solid?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, minHeight: 46, borderRadius: 23, borderWidth: 1.2, borderColor: c.blue, backgroundColor: solid ? c.blue : c.card,
        flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}>
      <Icon name={icon} size={18} color={solid ? "#FFFFFF" : c.blue} />
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 15, color: solid ? "#FFFFFF" : c.blue }}>{label}</Text>
    </Pressable>
  );
}

/**
 * A member's business card, opened by scanning its QR code or tapping its link (smbcircle.com/c/…). The same card and
 * rules as the website's card page: only what they switched on shows. Save contact, connect, message, see their
 * profile or business. Opening and saving count toward the owner's monthly totals; nothing about the viewer is kept.
 */
export default function CardView() {
  const { handle, save } = useLocalSearchParams<{ handle: string; save?: string }>();
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const { width } = useWindowDimensions();
  const [card, setCard] = useState<api.PublicCard | null | undefined>(undefined);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    api.cardPublic(handle).then((x) => {
      setCard(x);
      if (x && !x.paused) {
        api.cardCount(handle, "open").catch(() => {});
        if (save === "1") { api.cardCount(handle, "save").catch(() => {}); saveContact(x).catch(() => {}); }
      }
    }).catch(() => setCard(null));
  }, [handle, save]);

  if (card === undefined) return <View style={{ flex: 1, backgroundColor: c.sep }}><Loading /></View>;
  if (card === null) return <View style={{ flex: 1, backgroundColor: c.sep }}><Empty text={t("bc.gone")} /></View>;
  if (card.paused) return <View style={{ flex: 1, backgroundColor: c.sep, padding: 16 }}><Banner text={t("bc.paused", { name: card.name })} /></View>;

  const self = me?.id === card.id;
  const onSave = () => {
    api.cardCount(card.handle, "save").catch(() => {});
    saveContact(card).catch(() => showNotice(t("common.error")));
  };
  const connect = async () => {
    if (!me) return router.push("/sign-in");
    setAsked(true);
    try {
      const r = await api.connect(me.id, card.id);
      if (r !== "ok") { setAsked(false); showNotice(t(r === "off" ? "net.off" : "net.notAllowed")); }
    } catch { setAsked(false); }
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.sep }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40, alignItems: "stretch" }}>
      <Stack.Screen options={{ title: card.name }} />
      <View style={{ alignItems: "center" }}><BusinessCard d={card} scale={Math.min(1.12, (width - 40) / 300)} /></View>
      <Action solid icon="person-add-outline" label={t("bc.save")} onPress={onSave} />
      {!self ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Action icon={asked ? "time-outline" : "people-outline"} label={asked ? t("post.pending") : t("post.connect")} onPress={() => !asked && connect()} />
          <Action icon="paper-plane-outline" label={t("pr.message")} onPress={() => router.push(`/messages/${card.id}`)} />
        </View>
      ) : null}
      <View style={[{ backgroundColor: c.card, borderRadius: 20, paddingHorizontal: 14 }, SOFT]}>
        <Pressable onPress={() => router.push(`/members/${card.id}`)} accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60 }}>
          <Avatar uri={card.avatar} name={card.name} size={40} />
          <T v="label" style={{ flex: 1, fontSize: 15 }}>{t("bc.profile")}</T>
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
        {card.bizSlug ? (
          <Pressable onPress={() => router.push(`/businesses/${card.bizSlug}`)} accessibilityRole="link"
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: c.blueSoft, alignItems: "center", justifyContent: "center" }}><Icon name="storefront-outline" size={20} color={c.blue} /></View>
            <View style={{ flex: 1 }}>
              <T v="label" style={{ fontSize: 15 }}>{card.bizName}</T>
              {card.bizReviews ? <T v="small">{t("bc.reviews", { r: card.bizRating ?? "", n: card.bizReviews })}</T> : null}
            </View>
            <Icon name="chevron-forward" size={18} color={c.muted} />
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}
