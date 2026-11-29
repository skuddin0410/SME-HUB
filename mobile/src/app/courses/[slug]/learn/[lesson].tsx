import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Banner, Button, Card, Empty, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { lessonState, recordProgress, useOffline, useOnline, useProgress } from "@/lib/offline";

function Player({ uri, startAt, onPos }: { uri: string; startAt: number; onPos: (s: number) => void }) {
  const player = useVideoPlayer(uri, (p) => { p.currentTime = startAt; p.timeUpdateEventInterval = 5; });
  useEffect(() => {
    const sub = player.addListener("timeUpdate", (e) => onPos(e.currentTime));
    return () => { onPos(player.currentTime); sub.remove(); };
  }, [player]);
  return <VideoView player={player} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: "#000" }} nativeControls />;
}

/**
 * A lesson. Downloaded lessons play from the phone; position and "done" are saved on the phone first and synced
 * once back online, without undoing anything finished on the website.
 */
export default function LessonScreen() {
  const { slug, lesson } = useLocalSearchParams<{ slug: string; lesson: string }>();
  const t = useT();
  const online = useOnline();
  const d = useOffline((s) => s.downloads[lesson]);
  const st = useProgress(lesson);
  const [info, setInfo] = useState<{ title: string; type: string; body: string[]; video: string | null; locked: boolean } | null | undefined>(undefined);
  const lastSaved = useRef(0);

  useEffect(() => {
    (async () => {
      if (d) {
        setInfo({ title: d.title, type: d.type, body: d.body, video: d.file, locked: false });
      } else if (online) {
        const acc = await api.lessonAccess(lesson).catch(() => ({ ok: false }));
        const c = await api.course(slug).catch(() => null);
        const l = c?.lessons.find((x) => x.id === lesson);
        if (!l) return setInfo(null);
        if (!acc.ok) return setInfo({ title: l.title, type: l.type, body: [], video: null, locked: true });
        const content = await api.lessonContent(lesson);
        setInfo({ title: l.title, type: l.type, body: content?.body ?? [], video: content?.video_path ? await api.lessonVideoUrl(content.video_path) : null, locked: false });
      } else setInfo(null);
      recordProgress({ lesson_id: lesson, opened: true, video_pos: lessonState(lesson)?.video_pos ?? 0 });
    })();
  }, [lesson, online, Boolean(d)]);

  if (info === undefined) return <Screen><Loading /></Screen>;
  if (info === null) return <Screen><Empty text={online ? t("common.notAvailable") : t("common.offline")} /></Screen>;
  const onPos = (s: number) => {
    if (Math.abs(s - lastSaved.current) < 15 || st?.done_at) return;  // every 15 seconds of watching
    lastSaved.current = s;
    recordProgress({ lesson_id: lesson, video_pos: Math.round(s * 10) / 10 });
  };
  const needsWeb = info.type === "quiz" || info.type === "assignment";
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: info.title }} />
      <T v="title">{info.title}</T>
      {!online ? <Banner text={t("learn.saved")} /> : null}
      {info.locked ? <Banner kind="warn" text={t("learn.locked")} /> : null}
      {needsWeb ? (
        <Card>
          <T v="label">{t("learn.needsConnection")}</T>
          <T>{t("learn.quizOnline")}</T>
          <Button title={t("common.openWeb")} disabled={!online} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/courses/${slug}/learn/${lesson}`)} />
        </Card>
      ) : null}
      {info.video ? <Player uri={info.video} startAt={st?.video_pos ?? 0} onPos={onPos} /> : null}
      {info.type === "video" && !info.video && !info.locked && online ? (
        <Button kind="secondary" title={t("common.openWeb")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/courses/${slug}/learn/${lesson}`)} />
      ) : null}
      {info.body.map((para, i) => <T key={i}>{para}</T>)}
      {!needsWeb && !info.locked ? (
        <View style={{ marginTop: 8 }}>
          {st?.done_at ? <Banner kind="ok" text={`✓ ${t("learn.done")}`} />
            : <Button icon="checkmark" title={t("learn.markDone")} onPress={() => recordProgress({ lesson_id: lesson, done_at: new Date().toISOString() })} />}
        </View>
      ) : null}
    </Screen>
  );
}
