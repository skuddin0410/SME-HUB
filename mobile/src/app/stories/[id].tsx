import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Empty, Icon, LoadFailed, Loading, Row, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { markFeedChanged } from "@/lib/feed-signal";
import { useT } from "@/lib/i18n";
import { blockFlow, reportFlow } from "@/lib/safety";
import { showMenu } from "@/lib/sheet";

function Media({ url, kind }: { url: string; kind: "image" | "video" }) {
  const player = useVideoPlayer(kind === "video" ? url : null, (p) => { p.play(); });
  return kind === "video"
    ? <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
    : <Image source={{ uri: url }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel="Story" />;
}

/** One story, full screen. Tap the right side for the next photo or video, the left for the previous one. */
export default function StoryViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const { me } = useAuth();
  const [story, setStory] = useState<api.Story | null | undefined>(undefined);
  const [i, setI] = useState(0);
  const [url, setUrl] = useState<string | null>(null);

  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.stories().then((all) => setStory(all.find((s) => s.id === id) ?? null)).catch(() => setFailed(true)); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(load, [id]);
  const items = (story?.items ?? []).slice().sort((a, b) => a.position - b.position);
  useEffect(() => {
    const it = items[i];
    if (!it) return;
    api.storyMediaUrl(it).then(setUrl);
    if (me) api.markStorySeen(it.id, me.id);
  }, [story?.id, i]);

  const name = story?.company?.name ?? story?.author?.full_name ?? "";
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
      <Row style={{ padding: 12 }}>
        <Avatar uri={story?.company?.logo_url ?? story?.author?.avatar_url} name={name} size={36} />
        <View style={{ flex: 1 }}>
          <T v="label" style={{ color: "#fff" }}>{name}</T>
          {story ? <T v="small" style={{ color: "#ccc" }}>{ago(story.published_at, t.lang)}</T> : null}
        </View>
        {me && story?.author && story.author.id !== me.id ? (
          <Pressable hitSlop={12} accessibilityRole="button" accessibilityLabel={t("safe.reportStory")} onPress={() => {
            const who = story.author!;
            showMenu([
              { label: t("safe.reportStory"), destructive: true, onPress: () => reportFlow(t, (r) => api.reportStory(me.id, story.id, r)) },
              { label: t("safe.block", { name: who.full_name }), destructive: true, onPress: () => blockFlow(t, me.id, { id: who.id, name: who.full_name }, () => { markFeedChanged(); router.back(); }) },
            ]);
          }}>
            <Icon name="ellipsis-horizontal" color="#fff" size={26} />
          </Pressable>
        ) : null}
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t("common.done")} hitSlop={12}><Icon name="close" color="#fff" size={28} /></Pressable>
      </Row>
      {failed && !story ? <LoadFailed onRetry={load} /> : story === undefined ? <Loading /> : story === null ? <Empty text={t("common.notAvailable")} /> : (
        <View style={{ flex: 1 }}>
          {url ? <Media key={url} url={url} kind={items[i].kind} /> : <Loading />}
          <Pressable style={{ position: "absolute", start: 0, top: 0, bottom: 80, width: "35%" }} onPress={() => setI(Math.max(0, i - 1))}
            accessibilityRole="button" accessibilityLabel={t("common.back")} />
          <Pressable style={{ position: "absolute", end: 0, top: 0, bottom: 80, width: "35%" }}
            onPress={() => (i < items.length - 1 ? setI(i + 1) : router.back())} accessibilityRole="button" accessibilityLabel={t.lang === "fr" ? "Suivant" : "Next"} />
          {story.caption ? <T style={{ color: "#fff", padding: 16 }}>{story.caption}</T> : null}
        </View>
      )}
    </SafeAreaView>
  );
}
