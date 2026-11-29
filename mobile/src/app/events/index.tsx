import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { EventCard } from "@/components/EventCard";
import { Empty, LoadFailed, Loading, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useColors } from "@/lib/theme";

/** Upcoming events as picture cards, grouped by month (events without a date yet come last). */
export default function Events() {
  const t = useT();
  const c = useColors();
  const [list, setList] = useState<api.HubEvent[] | null>(null);
  const [now] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.events().then(setList).catch(() => setFailed(true)); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(load, []);
  const loc = t.lang === "fr" ? "fr-CA" : "en-CA";
  const groups: [string, api.HubEvent[]][] = [];
  for (const e of list ?? []) {
    const key = e.starts_at ? new Date(e.starts_at).toLocaleDateString(loc, { month: "long", year: "numeric" }) : t("ev.tba");
    const g = groups.find(([k]) => k === key);
    if (g) g[1].push(e); else groups.push([key, [e]]);
  }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.sep }} contentContainerStyle={{ padding: 14, gap: 14, paddingBottom: 32 }}>
      <Stack.Screen options={{ title: t("ev.upcoming") }} />
      {failed ? <LoadFailed onRetry={load} pad={false} /> : list === null ? <Loading /> : !list.length ? <Empty text={t("common.empty")} /> : groups.map(([month, evs]) => (
        <View key={month} style={{ gap: 12 }}>
          <T v="h2" style={{ fontSize: 17, textTransform: "capitalize" }}>{month}</T>
          {evs.map((e) => <EventCard key={e.id} e={e} now={now} />)}
        </View>
      ))}
    </ScrollView>
  );
}
