import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Switch, View } from "react-native";
import { Banner, Button, Card, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { enablePush, openPhoneSettings, type PushKind } from "@/lib/push";
import { useColors } from "@/lib/theme";

const ROWS: [PushKind, "notif.messages" | "notif.replies" | "notif.events" | "notif.learning"][] = [
  ["messages", "notif.messages"], ["replies", "notif.replies"], ["events", "notif.events"], ["learning", "notif.learning"],
];

/** Separate choices per kind. The phone asks for permission only when the member turns one on. */
export default function NotificationSettings() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [s, setS] = useState<Record<string, boolean> | null>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => { if (me) api.memberSettings(me.id).then((x) => setS(x ?? {})).catch(() => setS({})); }, [me?.id]);

  const set = async (k: PushKind, on: boolean) => {
    if (!me || !s) return;
    if (on) {
      const r = await enablePush(t.lang);
      if (r === "denied") return setDenied(true);
    }
    setS({ ...s, [`push_${k}`]: on });
    try { await api.setMemberSetting(me.id, `push_${k}`, on); } catch { setS({ ...s }); }
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("notif.title") }} />
      <T v="small">{t("notif.lead")}</T>
      {denied ? (<><Banner kind="warn" text={t("notif.denied")} /><Button kind="secondary" title={t("notif.openSettings")} onPress={openPhoneSettings} /></>) : null}
      {s === null ? <Loading /> : (
        <Card>
          {ROWS.map(([k, label]) => (
            <View key={k} style={{ flexDirection: "row", alignItems: "center", minHeight: 52, gap: 12 }}>
              <T v="label" style={{ flex: 1 }}>{t(label)}</T>
              <Switch value={Boolean(s[`push_${k}`])} onValueChange={(v) => set(k, v)} accessibilityLabel={t(label)} trackColor={{ true: c.blue, false: c.line }} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
