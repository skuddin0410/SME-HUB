import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Icon } from "./ui";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { FONT, useColors } from "@/lib/theme";
import { refreshUnread, useUnread } from "@/lib/unread";

/** A small red count, as on LinkedIn. */
export function Badge({ n }: { n: number }) {
  const c = useColors();
  if (!n) return null;
  return (
    <View style={{ position: "absolute", top: -4, end: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.red,
      alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.card }}>
      <Text allowFontScaling={false} style={{ color: "#FFFFFF", fontFamily: FONT.semi, fontSize: 10 }}>{n > 99 ? "99+" : n}</Text>
    </View>
  );
}

/**
 * The bar at the top of every tab, laid out like the LinkedIn app: your photo (opens Me: profile, saved, settings),
 * one search box for the whole Hub, and Messages with its unread count.
 */
export function TopBar() {
  const c = useColors();
  const t = useT();
  const { me } = useAuth();
  const u = useUnread();
  useFocusEffect(useCallback(() => { if (me) refreshUnread(me.id); }, [me?.id]));
  return (
    <SafeAreaView edges={["top"]} style={{ backgroundColor: c.card }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 8,
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
        <Pressable onPress={() => router.push("/more")} accessibilityRole="button" accessibilityLabel={t("top.me")} hitSlop={6}>
          <Avatar uri={me?.avatar_url} name={me?.full_name} size={32} />
        </Pressable>
        <Pressable onPress={() => router.push("/search")} accessibilityRole="search" accessibilityLabel={t("top.search")}
          style={({ pressed }) => ({ flex: 1, height: 34, borderRadius: 6, backgroundColor: c.search, flexDirection: "row", alignItems: "center",
            gap: 8, paddingHorizontal: 10, opacity: pressed ? 0.8 : 1 })}>
          <Icon name="search" size={17} color={c.ink} />
          <Text maxFontSizeMultiplier={1.5} style={{ flex: 1, fontFamily: FONT.semi, fontSize: 14, color: c.muted }}>{t("top.search")}</Text>
          <Pressable onPress={() => router.push("/card")} accessibilityRole="button" accessibilityLabel={t("bc.title")} hitSlop={8}>
            <Icon name="qr-code-outline" size={18} color={c.ink} />
          </Pressable>
        </Pressable>
        <Pressable onPress={() => router.push("/messages")} accessibilityRole="button" hitSlop={6}
          accessibilityLabel={u.messages ? `${t("top.messages")}, ${t("top.unread", { n: u.messages })}` : t("top.messages")}>
          <View><Icon name="chatbubble-ellipses-outline" size={25} color={c.muted} /><Badge n={u.messages} /></View>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
