import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { PostCard } from "@/components/PostCard";
import { Empty, LoadFailed, Loading, Screen } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";

export default function Saved() {
  const t = useT();
  const { me } = useAuth();
  const [list, setList] = useState<api.Post[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); if (me) api.savedPosts(me.id).then(setList).catch(() => setFailed(true)); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(load, [me?.id]);
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("more.saved") }} />
      {failed ? <LoadFailed onRetry={load} pad={false} /> : list === null ? <Loading /> : !list.length ? <Empty text={t("common.empty")} /> : list.map((p) => <PostCard key={p.id} p={p} me={me?.id ?? null} liked={false} bleed />)}
    </Screen>
  );
}
