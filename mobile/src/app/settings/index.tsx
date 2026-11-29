import { Stack, router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Card, ListItem, Screen, Segments, T } from "@/components/ui";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { openPolicy } from "@/lib/policies";
import { useAppPrefs } from "@/lib/prefs";

/** Settings: this phone's language and look, privacy and safety, the policies, and the account (including Delete account). */
export default function Settings() {
  const t = useT();
  const prefs = useAppPrefs();
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("more.settings") }} />
      <Card>
        <T v="label">{t("settings.language")}</T>
        <Segments label={t("settings.language")} value={prefs.lang} onChange={(lang) => prefs.set({ lang })} options={[["en", "English"], ["fr", "Français"]]} />
      </Card>
      <Card>
        <T v="label">{t("settings.theme")}</T>
        <Segments label={t("settings.theme")} value={prefs.theme} onChange={(theme) => prefs.set({ theme })}
          options={[["system", t("settings.system")], ["light", t("settings.light")], ["dark", t("settings.dark")]]} />
      </Card>
      <T v="label">{t("set.safety")}</T>
      <Card>
        <ListItem icon="notifications-outline" title={t("more.notifications")} onPress={() => router.push("/settings/notifications")} />
        <ListItem icon="ban-outline" title={t("safe.blockedList")} onPress={() => router.push("/settings/blocked")} />
        <ListItem icon="sparkles-outline" title={t("mc.settings")} onPress={() => router.push("/settings/maple")} />
      </Card>
      <T v="label">{t("set.policies")}</T>
      <Card>
        <ListItem icon="document-text-outline" title={t("pol.terms")} onPress={() => openPolicy("terms")} />
        <ListItem icon="lock-closed-outline" title={t("pol.privacy")} onPress={() => openPolicy("privacy")} />
        <ListItem icon="card-outline" title={t("pol.membership")} onPress={() => openPolicy("membership")} />
        <ListItem icon="people-outline" title={t("pol.guidelines")} onPress={() => openPolicy("guidelines")} />
      </Card>
      <T v="label">{t("set.account")}</T>
      <Card>
        <ListItem icon="open-outline" title={t("set.manage")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/settings`)} />
        <ListItem icon="trash-outline" title={t("del.title")} onPress={() => router.push("/settings/delete")} />
      </Card>
    </Screen>
  );
}
