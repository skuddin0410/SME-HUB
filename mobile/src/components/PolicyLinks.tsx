import { Pressable, Text, View } from "react-native";
import { useT } from "@/lib/i18n";
import { openPolicy, type PolicyKey } from "@/lib/policies";
import { FONT, useColors } from "@/lib/theme";

/** A row of small policy links (Terms of Use, Privacy Policy, …), as Apple asks for on sign-in and plan screens. */
export function PolicyLinks({ keys = ["terms", "privacy"], center = true }: { keys?: PolicyKey[]; center?: boolean }) {
  const c = useColors();
  const t = useT();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: center ? "center" : "flex-start", gap: 14 }}>
      {keys.map((k) => (
        <Pressable key={k} onPress={() => openPolicy(k)} accessibilityRole="link" hitSlop={6}>
          <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 13, color: c.blue, textDecorationLine: "underline" }}>{t(`pol.${k}` as const)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
