import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { Banner, Card, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { forgetThisPhone } from "@/lib/push";
import { showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

const SUPPORT = "notifications@smbcircle.com";
/** Where a member cancels a plan bought in the app (the store's own subscription page). */
const STORE_SUBS = Platform.OS === "ios" ? "https://apps.apple.com/account/subscriptions" : "https://play.google.com/store/account/subscriptions";

/**
 * Delete account, inside the app (Apple requires this when accounts can be created). The same deletion as the
 * website (delete_my_account) and the same Hub rule about who can close their own account. When the member can't
 * delete it themselves (a paid plan, or the Hub team closes accounts), they can cancel the plan or send the request.
 */
export default function DeleteAccount() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [may, setMay] = useState<"yes" | "paid" | "team" | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (me) api.canDeleteAccount(me.id).then(setMay).catch(() => setError(t("common.error"))); }, [me?.id]);

  const go = async () => {
    if (!me || typed.trim() !== "DELETE" || busy) return;
    setBusy(true); setError("");
    await forgetThisPhone().catch(() => {});
    const r = await api.deleteAccount(me.id).catch(() => "error");
    if (r) { setError(r === "last-admin" ? t("del.lastAdmin") : t("common.error")); setBusy(false); return; }
    showNotice(t("del.done"));
    router.replace("/sign-in");
  };
  const ask = () => Linking.openURL(`mailto:${SUPPORT}?subject=${encodeURIComponent("Please close my SMB Circle account")}&body=${encodeURIComponent(`Please delete my SMB Circle account.\n\nName: ${me?.full_name ?? ""}\nMember ID: ${me?.id ?? ""}`)}`);
  const pill = (label: string, onPress: () => void, solid = false) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 23, borderWidth: 1.2, borderColor: solid ? c.red : c.blue, backgroundColor: solid ? c.red : c.card, alignItems: "center", justifyContent: "center", paddingHorizontal: 18 }}>
      <Text style={{ fontFamily: FONT.semi, fontSize: 15, color: solid ? "#FFFFFF" : c.blue }}>{label}</Text>
    </Pressable>
  );
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("del.title") }} />
      <Card>
        <T>{t("del.what")}</T>
        <T v="small">{t("del.biz")}</T>
      </Card>
      {error ? <Banner kind="warn" text={error} /> : null}
      {may === null && !error ? <Loading /> : may === "yes" ? (
        <Card>
          <T v="label">{t("del.type")}</T>
          <TextInput value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" placeholderTextColor={c.muted} accessibilityLabel={t("del.type")}
            style={[{ minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: c.line, paddingHorizontal: 12, color: c.ink, fontFamily: FONT.semi, fontSize: 16, backgroundColor: c.field },
              Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
          <View style={{ opacity: typed.trim() === "DELETE" && !busy ? 1 : 0.45 }}>{pill(busy ? "…" : t("del.go"), go, true)}</View>
        </Card>
      ) : may === "paid" ? (
        <Card>
          <T>{t("del.paid")}</T>
          {pill(t("del.cancelPlan"), () => Linking.openURL(STORE_SUBS))}
          {pill(t("del.ask"), ask)}
        </Card>
      ) : may === "team" ? (
        <Card><T>{t("del.team")}</T>{pill(t("del.ask"), ask)}</Card>
      ) : null}
    </Screen>
  );
}
