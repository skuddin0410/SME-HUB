import { useEffect, useState } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";
import { MapleMark } from "./MapleMark";
import { Icon, SOFT, T } from "./ui";
import { PolicyLinks } from "./PolicyLinks";
import * as api from "@/lib/api";
import { useT } from "@/lib/i18n";
import { FONT, useColors } from "@/lib/theme";

/**
 * What Maple sends to the AI service, in plain words, and the member's choice. Shown the first time they open Maple
 * (Apple asks apps to say this and get permission first), and again in Settings → Maple AI.
 */
export function MapleConsentBody({ me, onAgree, onLater, agreed }: { me: string; onAgree?: () => void; onLater?: () => void; agreed?: boolean }) {
  const c = useColors();
  const t = useT();
  const [use, setUse] = useState(true);
  useEffect(() => { api.mapleUseProfile(me).then(setUse).catch(() => {}); }, [me]);
  const toggle = (v: boolean) => { setUse(v); api.setMapleUseProfile(me, v).catch(() => setUse(!v)); };
  const row = (icon: React.ComponentProps<typeof Icon>["name"], text: string, colour = c.blue) => (
    <View style={{ flexDirection: "row", gap: 10 }}><Icon name={icon} size={18} color={colour} /><T style={{ flex: 1, color: c.ink }}>{text}</T></View>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
      <View style={[{ backgroundColor: c.card, borderRadius: 24, padding: 18, gap: 14 }, SOFT]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><MapleMark size={44} /><T v="h2" style={{ fontSize: 20, flex: 1 }}>{t("mc.title")}</T></View>
        <T style={{ color: c.text }}>{t("mc.how")}</T>
        {row("arrow-up-circle-outline", t("mc.sent1"))}
        {row("location-outline", t("mc.sent2"))}
        {row("shield-checkmark-outline", t("mc.never"), c.ok)}
        {row("time-outline", t("mc.kept"), c.muted)}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.sep, borderRadius: 14, padding: 12 }}>
          <T v="label" style={{ flex: 1, fontSize: 14 }}>{t("mc.useProfile")}</T>
          <Switch value={use} onValueChange={toggle} accessibilityLabel={t("mc.useProfile")} trackColor={{ true: c.blue, false: c.line }} thumbColor="#FFFFFF" />
        </View>
        {agreed ? <T v="small" style={{ color: c.ok }}>✓ {t("mc.agreed")}</T> : null}
      </View>
      {onAgree ? (
        <Pressable onPress={onAgree} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 48, borderRadius: 24, backgroundColor: c.blue, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
          <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: "#FFFFFF" }}>{t("mc.agree")}</Text>
        </Pressable>
      ) : null}
      {onLater ? (
        <Pressable onPress={onLater} accessibilityRole="button" style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: FONT.semi, fontSize: 15, color: c.muted }}>{onAgree ? t("mc.notNow") : t("mc.withdraw")}</Text>
        </Pressable>
      ) : null}
      <PolicyLinks />
    </ScrollView>
  );
}
