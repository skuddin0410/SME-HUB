import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { MapleConsentBody } from "@/components/MapleConsent";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { hasMapleConsent, withdrawMapleConsent } from "@/lib/maple-consent";
import { showNotice } from "@/lib/sheet";
import { useColors } from "@/lib/theme";

/** Settings → Maple AI: what Maple sends to the AI service, the "use my city and skills" choice, and withdrawing consent. */
export default function MapleSettings() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [agreed, setAgreed] = useState(false);
  useFocusEffect(useCallback(() => { if (me) hasMapleConsent(me.id).then(setAgreed).catch(() => {}); }, [me?.id]));
  if (!me) return null;
  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <Stack.Screen options={{ title: t("mc.settings") }} />
      <MapleConsentBody me={me.id} agreed={agreed}
        onLater={agreed ? () => { withdrawMapleConsent(me.id).catch(() => {}); setAgreed(false); showNotice(t("mc.withdrawn")); } : undefined} />
    </View>
  );
}
