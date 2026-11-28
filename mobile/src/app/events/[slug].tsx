import { Stack, router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { Banner, Button, Card, Empty, Loading, Pill, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { eventTimes } from "@/lib/format";
import { useT } from "@/lib/i18n";

/**
 * An event: date, the event's own time and the member's local time, where (or online), and registration.
 * The Zoom or YouTube Live link appears only once registered (the database only gives it to registered members).
 */
export default function Event() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useT();
  const { me } = useAuth();
  const [e, setE] = useState<Awaited<ReturnType<typeof api.event>> | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => api.event(slug, me?.id ?? null).then(setE).catch(() => setE(null));
  useEffect(() => { load(); }, [slug, me?.id]);
  if (e === undefined) return <Screen><Loading /></Screen>;
  if (e === null) return <Screen><Empty text={t("common.notAvailable")} /></Screen>;
  const w = eventTimes(e.starts_at, e.tz, t.lang);
  const paid = (e.price ?? 0) > 0;
  const toggle = async () => {
    if (!me) return router.push("/sign-in");
    setBusy(true); setErr("");
    try { await api.rsvp(e.id, me.id, !e.going); await load(); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: e.type }} />
      <Card>
        {e.cancelled_at ? <Pill text={t("event.cancelled")} /> : e.going ? <Pill text={t("event.going")} bg="#DDF3E4" fg="#17552F" /> : null}
        <T v="title">{e.title}</T>
        <T v="label">{w ? `${w.date} · ${w.time}` : e.when_label}</T>
        {w?.local ? <T v="small">{t("event.localTime", { t: w.local })}</T> : null}
        <T v="small">{e.fmt === "online" ? t("event.online") : [e.venue, e.city, e.prov].filter(Boolean).join(", ")}</T>
        {e.going && e.link ? <Button icon="videocam-outline" title={t("event.join")} onPress={() => Linking.openURL(e.link)} /> : null}
        {!e.cancelled_at ? (paid && !e.going
          ? <Button kind="secondary" title={t("event.paid")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/events/${e.slug}`)} />
          : <Button kind={e.going ? "secondary" : "primary"} title={e.going ? t("event.cancel") : t("event.register")} onPress={toggle} busy={busy} />) : null}
        {err ? <Banner kind="warn" text={err} /> : null}
      </Card>
      {e.description ? <Card><T>{e.description}</T></Card> : null}
    </Screen>
  );
}
