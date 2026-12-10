import * as AppleAuthentication from "expo-apple-authentication";
import { Image } from "expo-image";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { PolicyLinks } from "@/components/PolicyLinks";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Banner, Button, Field, Screen, T } from "@/components/ui";
import { CONFIGURED, SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useColorScheme } from "react-native";
import { useAppPrefs } from "@/lib/prefs";
import { afterSignIn, enabledProviders, needsFinish, signInWithApple, signInWithBrowser, type Provider, type SocialResult } from "@/lib/social";

/**
 * The same account as smbcircle.com: email and password, or Google, LinkedIn and (on iPhone) Apple. A new Google, LinkedIn
 * or Apple member gives the sign-up form's details once on "Finish your profile"; email sign-up stays on the website
 * (its checks and welcome emails run there).
 */
export default function SignIn() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [social, setSocial] = useState<Record<Provider, boolean>>({ google: false, linkedin_oidc: false, apple: false });
  const [going, setGoing] = useState<Provider | null>(null);
  useEffect(() => {
    if (CONFIGURED) enabledProviders().then(setSocial);
  }, []);
  const anySocial = social.google || social.linkedin_oidc || social.apple;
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
  const viaProvider = async (p: Provider) => {
    if (going || busy) return;
    setError("");
    setGoing(p);
    const res: SocialResult = p === "apple" ? await signInWithApple() : await signInWithBrowser(p);
    if (!res.ok) {
      setGoing(null);
      if (!res.cancelled) setError(t("signin.socialFail"));
      return;
    }
    await afterSignIn();
    setGoing(null);
    router.replace(needsFinish(res.user) ? "/finish" : "/");
  };  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Screen edges={["top", "bottom"]} style={{ paddingTop: 48, gap: 18 }}>
        <Image source={dark ? require("../../assets/splash-logo-dark.png") : require("../../assets/splash-logo.png")}
          style={{ width: 220, height: 56 }} contentFit="contain" accessibilityLabel="SMB Circle" />
        <View style={{ gap: 6 }}>
          <T v="title">{t("signin.title")}</T>
          <T v="small">{t(anySocial ? "signin.leadSocial" : "signin.lead")}</T>
        </View>
        {social.apple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={12}
            style={{ height: 44, opacity: going && going !== "apple" ? 0.5 : 1 }}
            onPress={() => viaProvider("apple")}
          />
        )}
        {social.google && <Button kind="secondary" icon="logo-google" title={t("signin.google")} onPress={() => viaProvider("google")} busy={going === "google"} disabled={!!going && going !== "google"} />}
        {social.linkedin_oidc && <Button kind="secondary" icon="logo-linkedin" title={t("signin.linkedin")} onPress={() => viaProvider("linkedin_oidc")} busy={going === "linkedin_oidc"} disabled={!!going && going !== "linkedin_oidc"} />}
        {anySocial && <T v="small" style={{ textAlign: "center" }}>{t("signin.or")}</T>}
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
