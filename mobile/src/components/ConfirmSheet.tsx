import { Pressable, StyleSheet, Text, View } from "react-native";
import { T } from "./ui";
import { FONT, useColors } from "@/lib/theme";

/**
 * A question that slides up from the bottom of the screen, as in the LinkedIn app ("Discard this post?").
 * Drawn inside the app rather than as a system pop-up, so it works the same on iPhone, Android and the web preview.
 */
export function ConfirmSheet({ title, yes, no, onYes, onNo }: { title: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  const c = useColors();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end", zIndex: 10 }]} accessibilityViewIsModal>
      <Pressable style={{ flex: 1 }} onPress={onNo} accessibilityRole="button" accessibilityLabel={no} />
      <View style={{ backgroundColor: c.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 24, gap: 10 }}>
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, marginBottom: 4 }} />
        <T v="h2" style={{ fontSize: 18 }}>{title}</T>
        <Pressable onPress={onYes} accessibilityRole="button"
          style={({ pressed }) => ({ minHeight: 46, borderRadius: 23, backgroundColor: c.red, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
          <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: "#FFFFFF" }}>{yes}</Text>
        </Pressable>
        <Pressable onPress={onNo} accessibilityRole="button"
          style={({ pressed }) => ({ minHeight: 46, borderRadius: 23, borderWidth: 1.2, borderColor: c.muted, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
          <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: c.ink }}>{no}</Text>
        </Pressable>
      </View>
    </View>
  );
}
