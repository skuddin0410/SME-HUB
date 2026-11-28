import { Image } from "expo-image";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { PolicyLinks } from "@/components/PolicyLinks";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Banner, Button, Field, Screen, T } from "@/components/ui";
import { CONFIGURED, SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useColorScheme } from "react-native";
import { useAppPrefs } from "@/lib/prefs";

/** The same account as smehub.ca. New members join on the website (its sign-up checks and welcome emails run there). */
export default function SignIn() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const system = useColorScheme();
  const { theme } = useAppPrefs();
  const dark = (theme === "system" ? system : theme) === "dark";

  const go = async () => {
    setError("");
    if (!CONFIGURED) return setError(t("signin.notConfigured"));
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (e) return setError(t("signin.bad"));
    router.replace("/");
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Screen edges={["top", "bottom"]} style={{ paddingTop: 48, gap: 18 }}>
        <Image source={dark ? require("../../assets/splash-logo-dark.png") : require("../../assets/splash-logo.png")}
          style={{ width: 220, height: 56 }} contentFit="contain" accessibilityLabel="SME Hub" />
        <View style={{ gap: 6 }}>
          <T v="title">{t("signin.title")}</T>
          <T v="small">{t("signin.lead")}</T>
        </View>
        <Field label={t("signin.email")} value={email} onChange={setEmail} keyboard="email-address" autoComplete="email" />
        <Field label={t("signin.password")} value={password} onChange={setPassword} secure autoComplete="password" onSubmit={go} />
        {error ? <Banner kind="warn" text={error} /> : null}
        <Button title={t("signin.go")} onPress={go} busy={busy} disabled={!email || !password} />
        <Button kind="ghost" title={t("signin.forgot")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/auth/forgot-password`)} />
        <Button kind="secondary" title={t("signin.join")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/auth/sign-up`)} />
        <T v="small" style={{ textAlign: "center" }}>{t("pol.agree")}</T>
        <PolicyLinks />
      </Screen>
    </KeyboardAvoidingView>
  );
}
