import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { PostCard } from "@/components/PostCard";
import { Banner, Button, Card, Empty, LoadFailed, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";

/** A group. Public groups: join and read. Private groups: ask to join; posts show only once a member (the database decides). */
export default function Group() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useT();
  const { me } = useAuth();
  const [g, setG] = useState<Awaited<ReturnType<typeof api.group>> | undefined>(undefined);
  const [posts, setPosts] = useState<api.Post[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    const x = await api.group(slug, me?.id ?? null).catch(() => { setFailed(true); return undefined; });
    if (x === undefined) return;
    setG(x);
    if (x) setPosts(await api.feed(undefined, { groupId: x.id }).catch(() => []));
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(() => { load(); }, [slug, me?.id]);
  if (failed) return <Screen><LoadFailed onRetry={load} pad={false} /></Screen>;
  if (g === undefined) return <Screen><Loading /></Screen>;
  if (g === null) return <Screen><Empty text={t("common.notAvailable")} /></Screen>;
  const join = async () => {
    if (!me) return router.push("/sign-in");
    setBusy(true);
    try { await api.joinGroup(g, me.id); if (g.is_private) setNote(t("group.requested")); await load(); }
    catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: g.name }} />
      <Card>
        <T v="title">{g.name}</T>
        {g.description ? <T>{g.description}</T> : null}
        {g.is_private ? <T v="small">{t("group.private")}</T> : null}
        {g.member ? <Button kind="secondary" icon="create-outline" title={t("home.compose")} onPress={() => router.push({ pathname: "/compose", params: { group: g.id } })} />
          : g.requested ? <Banner text={t("group.requested")} />
          : <Button title={g.is_private ? t("group.request") : t("group.join")} onPress={join} busy={busy} />}
      </Card>
      {note ? <Banner text={note} /> : null}
      {posts.map((p) => <PostCard key={p.id} p={p} me={me?.id ?? null} liked={false} bleed />)}
    </Screen>
  );
}
