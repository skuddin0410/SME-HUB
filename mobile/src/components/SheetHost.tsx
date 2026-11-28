import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./ui";
import { useT } from "@/lib/i18n";
import { closeMenu, useSheet } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

/** Draws the in-app menu (slides up from the bottom) and the short message strip. Mounted once, over every screen. */
export function SheetHost() {
  const c = useColors();
  const t = useT();
  const { menu, notice } = useSheet();
  const insets = useSafeAreaInsets();
  return (
    <>
      {menu ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end", zIndex: 50 }]} accessibilityViewIsModal>
          <Pressable style={{ flex: 1 }} onPress={closeMenu} accessibilityRole="button" accessibilityLabel={t("common.cancel")} />
          <View style={{ backgroundColor: c.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8, paddingBottom: 12 + insets.bottom }}>
            <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, marginBottom: 6 }} />
            {menu.title ? <T v="label" style={{ paddingHorizontal: 20, paddingVertical: 8, fontSize: 15 }}>{menu.title}</T> : null}
            {menu.options.map((o) => (
              <Pressable key={o.label} onPress={() => { closeMenu(); o.onPress(); }} accessibilityRole="button"
                style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: 20, justifyContent: "center", backgroundColor: pressed ? c.bg : c.card })}>
                <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 16, color: o.destructive ? c.red : c.ink }}>{o.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={closeMenu} accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: 20, justifyContent: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: pressed ? c.bg : c.card })}>
              <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: c.muted }}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {notice ? (
        <View pointerEvents="none" style={{ position: "absolute", start: 16, end: 16, bottom: 80 + insets.bottom, zIndex: 60, backgroundColor: c.ink, borderRadius: 10, padding: 14 }}
          accessibilityLiveRegion="polite" accessibilityRole="alert">
          <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 14, color: c.bg }}>{notice}</Text>
        </View>
      ) : null}
    </>
  );
}
