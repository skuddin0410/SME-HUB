import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import { Text, View } from "react-native";
import { Avatar, Card, ListItem, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { toAppTarget } from "@/lib/links";
import { useMobileSettings } from "@/lib/mobile-context";
import { forgetThisPhone } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { FONT, useColors } from "@/lib/theme";

/** Profile, saved items, downloads and settings, plus the pages and links the Hub team adds. */
export default function More() {
  const t = useT();
  const { me } = useAuth();
  const s = useMobileSettings();
  const c = useColors();
  const [waiting, setWaiting] = useState(0);
  useFocusEffect(useCallback(() => { if (me) api.leadsWaiting().then(setWaiting).catch(() => {}); }, [me?.id]));
  const open = (url: string) => {
    const target = toAppTarget(url);
    if (target) router.push({ pathname: target.pathname as never, params: target.params });
    else WebBrowser.openBrowserAsync(url.startsWith("/") ? SITE_URL + url : url);
  };
  return (
    <Screen edges={[]}>
      {me ? (
        <Card onPress={() => router.push(`/members/${me.id}`)} label={t("more.profile")}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <Avatar uri={me.avatar_url} name={me.full_name} size={52} />
            <View style={{ flex: 1 }}><T v="h2">{me.full_name}</T><T v="small">{t("more.profile")}</T></View>
          </View>
        </Card>
      ) : null}
      <Card>
        <ListItem icon="briefcase-outline" title={t("ld.title")} sub={waiting ? t("ld.waiting") : undefined} onPress={() => router.push("/leads")}
          right={waiting ? <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: c.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
            <Text style={{ fontFamily: FONT.semi, fontSize: 12, color: "#FFFFFF" }}>{waiting}</Text></View> : undefined} />
        <ListItem icon="qr-code-outline" title={t("bc.title")} onPress={() => router.push("/card")} />
        <ListItem icon="scan-outline" title={t("bc.scan")} onPress={() => router.push({ pathname: "/card", params: { tab: "scan" } })} />
        <ListItem icon="create-outline" title={t("pr.editShort")} onPress={() => router.push("/profile/edit")} />
        <ListItem icon="bookmark-outline" title={t("more.saved")} onPress={() => router.push("/saved")} />
        <ListItem icon="download-outline" title={t("more.downloads")} onPress={() => router.push("/downloads")} />
        <ListItem icon="calendar-outline" title={t("more.events")} onPress={() => router.push("/events")} />
        <ListItem icon="school-outline" title={t("more.courses")} onPress={() => router.push("/learn")} />
        <ListItem icon="briefcase-outline" title={t("more.jobs")} onPress={() => router.push("/jobs")} />
        {s.storeEnabled ? <ListItem icon="star-outline" title={t("more.plans")} onPress={() => router.push("/plans")} /> : null}
      </Card>
      {s.pages.length || s.more.length ? (
        <Card>
          {s.pages.map((p) => <ListItem key={p.id} icon="albums-outline" title={(t.lang === "fr" && p.title_fr) || p.title} onPress={() => router.push(`/page/${p.id}`)} />)}
          {s.more.map((m) => <ListItem key={m.url} icon="open-outline" title={(t.lang === "fr" && m.label_fr) || m.label} onPress={() => open(m.url)} />)}
        </Card>
      ) : null}
      <Card>
        <ListItem icon="settings-outline" title={t("more.settings")} onPress={() => router.push("/settings")} />
        <ListItem icon="help-circle-outline" title={t("more.help")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/help`)} />
        <ListItem icon="log-out-outline" title={t("more.signout")} onPress={async () => { await forgetThisPhone(); await supabase.auth.signOut(); router.replace("/sign-in"); }} />
      </Card>
      <T v="small" style={{ textAlign: "center" }}>{t("settings.version", { v: Constants.expoConfig?.version ?? "1.0.0" })}</T>
    </Screen>
  );
}
