import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Avatar, Card, Empty, ListItem, LoadFailed, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { eventTimes } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useMobileSettings } from "@/lib/mobile-context";
import type { Section } from "@/lib/mobile-settings";
import { catTerms, ftsQuery } from "@/lib/search";

/** A page the Hub team built from sections on the website. Every section reads live Hub content, so an edit shows in both places. */
function SectionView({ s }: { s: Section }) {
  const t = useT();
  const [items, setItems] = useState<{ key: string; title: string; sub?: string; image?: string | null; go: () => void }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    (async () => {
      setFailed(false);
      const pick = <X extends { id?: string; slug?: string }>(xs: X[]) => (s.ids ? xs.filter((x) => s.ids!.includes(x.slug ?? "") || s.ids!.includes(x.id ?? "")) : xs).slice(0, s.limit);
      try {
        if (s.type === "events") setItems(pick(await api.events(40)).map((e) => {
          const w = eventTimes(e.starts_at, e.tz, t.lang);
          return { key: e.id, title: e.title, sub: w ? `${w.date} · ${w.time}` : e.when_label, go: () => router.push(`/events/${e.slug}`) };
        }));
        else if (s.type === "directory") setItems(pick(await api.searchBusinesses(ftsQuery(s.filter ?? ""), "", "", catTerms(s.filter ?? ""))).map((b) => ({
          key: b.id, title: b.name, sub: [b.category, b.city].filter(Boolean).join(" · "), image: b.logo_url, go: () => router.push(`/businesses/${b.slug}`) })));
        else if (s.type === "groups") setItems(pick(await api.searchGroups(s.filter ?? "")).map((g) => ({ key: g.id, title: g.name, sub: g.description, go: () => router.push(`/groups/${g.slug}`) })));
        else if (s.type === "courses") {
          const { data } = await (await import("@/lib/supabase")).supabase.from("courses").select("id, slug, title, summary").eq("status", "published").limit(40);
          setItems(pick((data ?? []) as api.Course[]).map((c) => ({ key: c.id, title: c.title, sub: c.summary, go: () => router.push(`/courses/${c.slug}`) })));
        } else {
          const content = await api.siteContent();
          const list = s.type === "videos" ? content.podcast : [...content.blog, ...content.news];
          setItems(list.filter((a) => !s.ids || s.ids.some((id) => a.url.endsWith(`/${id}`))).slice(0, s.limit)
            .map((a) => ({ key: a.url, title: a.title, image: a.image, go: () => WebBrowser.openBrowserAsync(a.url) })));
        }
      } catch { setFailed(true); }
    })();
  }, [s, tries]);
  const title = (t.lang === "fr" && s.title_fr) || s.title;
  return (
    <View style={{ gap: 8 }}>
      <T v="h2">{title}</T>
      {failed && !items ? <LoadFailed onRetry={() => setTries((n) => n + 1)} pad={false} /> : items === null ? <Loading /> : !items.length ? <T v="small">{t("common.empty")}</T> : s.type === "articles" || s.type === "videos" ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          {items.map((i) => (
            <Card key={i.key} onPress={i.go} label={i.title} style={{ width: 220 }}>
              {i.image ? <Image source={{ uri: i.image }} style={{ height: 110, borderRadius: 10 }} contentFit="cover" accessible={false} /> : null}
              <T v="label" lines={3}>{i.title}</T>
            </Card>
          ))}
        </ScrollView>
      ) : (
        <Card>{items.map((i) => <ListItem key={i.key} title={i.title} sub={i.sub} onPress={i.go} avatar={i.image !== undefined ? <Avatar uri={i.image} name={i.title} square /> : undefined} />)}</Card>
      )}
    </View>
  );
}

export default function TeamPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const page = useMobileSettings().pages.find((p) => p.id === id);
  if (!page) return <Screen><Empty text={t("common.notAvailable")} /></Screen>;
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: (t.lang === "fr" && page.title_fr) || page.title }} />
      {page.sections.map((s, i) => <SectionView key={i} s={s} />)}
    </Screen>
  );
}
