import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { PostCard } from "@/components/PostCard";
import { Avatar, Banner, Card, Empty, Field, ListItem, Loading, Row, Screen, Segments, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { eventTimes } from "@/lib/format";
import { catTerms, ftsQuery } from "@/lib/search";
import { useT } from "@/lib/i18n";

type Kind = "businesses" | "people" | "groups" | "events" | "posts";
const PROVINCES = ["", "AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];

/** The top bar's search: businesses, people, groups, events and posts. Businesses by name, service, city or province. */
export default function Search() {
  const t = useT();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ kind?: Kind }>();
  const [kind, setKind] = useState<Kind>(params.kind && ["businesses", "people", "groups", "events", "posts"].includes(params.kind) ? params.kind : "businesses");
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [prov, setProv] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [res, setRes] = useState<unknown[]>([]);

  useEffect(() => {
    let live = true;
    const run = setTimeout(async () => {
      setBusy(true); setError(false);
      try {
        const r = kind === "businesses" ? await api.searchBusinesses(ftsQuery(q), prov, city.trim(), catTerms(q))
          : kind === "people" ? await api.searchPeople(q.trim(), prov)
          : kind === "groups" ? await api.searchGroups(q.trim())
          : kind === "events" ? (await api.events(40)).filter((e) => !q || e.title.toLowerCase().includes(q.toLowerCase()) || e.city.toLowerCase().includes(q.toLowerCase()))
          : await api.searchPosts(q.trim());
        if (live) setRes(r);
      } catch { if (live) { setError(true); setRes([]); } }
      if (live) setBusy(false);
    }, 300);
    return () => { live = false; clearTimeout(run); };
  }, [kind, q, city, prov]);

  return (
    <Screen edges={[]}>
      <Field label={t("discover.search")} value={q} onChange={setQ} placeholder={kind === "businesses" ? t("discover.hint") : undefined} />
      <Segments<Kind> label={t("top.search")} value={kind} onChange={(k) => { setKind(k); setRes([]); }} options={[
        ["businesses", t("discover.businesses")], ["people", t("discover.people")], ["groups", t("discover.groups")],
        ["events", t("discover.events")], ["posts", t("discover.posts")]]} />
      {kind === "businesses" || kind === "people" ? (
        <View style={{ gap: 8 }}>
          {kind === "businesses" ? <Field label={t("discover.city")} value={city} onChange={setCity} /> : null}
          <T v="label">{t("discover.province")}</T>
          <Segments label={t("discover.province")} value={prov} onChange={setProv} options={PROVINCES.map((p) => [p, p || t("discover.any")] as [string, string])} />
        </View>
      ) : null}
      {error ? <Banner kind="warn" text={t("common.error")} /> : null}
      {busy && !res.length ? <Loading /> : null}
      {!busy && !res.length && !error ? <Empty text={t("common.empty")} /> : null}

      {kind === "businesses" && (res as api.BizResult[]).map((b) => (
        <Card key={b.id} onPress={() => router.push(`/businesses/${b.slug}`)} label={`${b.name}, ${b.category}, ${b.city}`}>
          <Row>
            <Avatar uri={b.logo_url} name={b.name} square size={48} />
            <View style={{ flex: 1 }}>
              <T v="label">{b.name}</T>
              <T v="small" lines={1}>{[b.category, [b.city, b.province].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</T>
              {b.reviews ? <T v="small">★ {Number(b.rating ?? 0).toFixed(1)} · {t("biz.reviews", { n: b.reviews })}</T> : null}
            </View>
          </Row>
        </Card>
      ))}
      {kind === "people" && (res as (api.Person & { location: string })[]).map((p) => (
        <ListItem key={p.id} title={p.full_name} sub={[p.headline, p.location].filter(Boolean).join(" · ")} avatar={<Avatar uri={p.avatar_url} name={p.full_name} />}
          onPress={() => router.push(`/members/${p.id}`)} />
      ))}
      {kind === "groups" && (res as { id: string; slug: string; name: string; description: string; is_private: boolean }[]).map((g) => (
        <ListItem key={g.id} title={g.name} sub={g.is_private ? t("group.private") : g.description} icon={g.is_private ? "lock-closed-outline" : "people-outline"}
          onPress={() => router.push(`/groups/${g.slug}`)} />
      ))}
      {kind === "events" && (res as api.HubEvent[]).map((e) => {
        const w = eventTimes(e.starts_at, e.tz, t.lang);
        return <ListItem key={e.id} title={e.title} sub={w ? `${w.date} · ${w.time}` : e.when_label} icon="calendar-outline" onPress={() => router.push(`/events/${e.slug}`)} />;
      })}
      {kind === "posts" && (res as api.Post[]).map((p) => <PostCard key={p.id} p={p} me={me?.id ?? null} liked={false} bleed />)}
    </Screen>
  );
}
