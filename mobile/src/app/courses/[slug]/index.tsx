import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { showNotice } from "@/lib/sheet";
import { Banner, Button, Card, Empty, Icon, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { bytes } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { downloadLesson, refreshCourse, removeDownload, useOffline, useOnline } from "@/lib/offline";
import { view } from "@/lib/progress-core";
import { useColors } from "@/lib/theme";

type C = NonNullable<Awaited<ReturnType<typeof api.course>>>;

/** A course outline. Each video or reading can be downloaded; graded quizzes and assignments are marked as needing a connection. */
export default function CourseScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const online = useOnline();
  const [course, setCourse] = useState<C | null | undefined>(undefined);
  const [enrolled, setEnrolled] = useState(true);
  const downloads = useOffline((s) => s.downloads);
  const busy = useOffline((s) => s.busy);
  const cache = useOffline((s) => s.cache);
  const queue = useOffline((s) => s.queue);

  useEffect(() => {
    (async () => {
      if (!online) {
        // offline: the outline comes from what was downloaded
        const mine = Object.values(downloads).filter((d) => d.courseSlug === slug);
        setCourse(mine.length ? { id: "", slug, title: mine[0].courseTitle, summary: "", lessons: mine.map((d, i) => ({ id: d.lessonId, title: d.title, type: d.type as api.Lesson["type"], minutes: 0, position: i, section: null })) } : null);
        return;
      }
      const x = await api.course(slug).catch(() => null);
      setCourse(x);
      if (x && me) {
        const mine = await api.myLearning(me.id).catch(() => []);
        setEnrolled(mine.some((e) => e.course_id === x.id));
        refreshCourse(x.id, me.id).catch(() => {});
      }
    })();
  }, [slug, online, me?.id]);

  if (course === undefined) return <Screen><Loading /></Screen>;
  if (course === null) return <Screen><Empty text={online ? t("common.notAvailable") : t("common.offline")} /></Screen>;
  const total = Object.values(downloads).filter((d) => d.courseSlug === slug).reduce((n, d) => n + d.bytes, 0);

  const download = async (l: api.Lesson) => {
    try { await downloadLesson(l, course); }
    catch (e) { showNotice((e as Error).message === "not-eligible" ? t("learn.locked") : t("common.error")); }
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: course.title }} />
      {api.coverUrl(course.cover_url) ? <Image source={{ uri: api.coverUrl(course.cover_url)! }} style={{ width: "100%", aspectRatio: 2, borderRadius: 16, backgroundColor: c.line }} contentFit="cover" accessible={false} /> : null}
      <T v="title">{course.title}</T>
      {course.summary ? <T>{course.summary}</T> : null}
      {!online ? <Banner text={t("common.offline")} /> : null}
      {!enrolled && online ? <Button title={t("learn.enrol")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/courses/${slug}`)} /> : null}
      {total ? <T v="small">{t("downloads.total", { size: bytes(total) })}</T> : null}
      <Card>
        {course.lessons.map((l) => {
          const st = view(cache, queue, l.id);
          const d = downloads[l.id];
          const online_only = l.type === "quiz" || l.type === "assignment";
          const canOpen = online || d;
          return (
            <View key={l.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <Pressable style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center", opacity: canOpen ? 1 : 0.5 }} disabled={!canOpen}
                onPress={() => router.push(`/courses/${slug}/learn/${l.id}`)} accessibilityRole="link"
                accessibilityLabel={`${l.title}${st?.done_at ? `, ${t("learn.done")}` : ""}${online_only ? `, ${t("learn.needsConnection")}` : ""}`}>
                <Icon name={st?.done_at ? "checkmark-circle" : l.type === "video" ? "play-circle-outline" : l.type === "text" ? "document-text-outline" : "help-circle-outline"}
                  color={st?.done_at ? c.ok : c.muted} size={22} />
                <View style={{ flex: 1 }}>
                  <T v="label" lines={2}>{l.title}</T>
                  <T v="small">{online_only ? t("learn.needsConnection") : d ? `${t("learn.downloaded")} · ${bytes(d.bytes)}` : l.minutes ? `${l.minutes} min` : ""}</T>
                </View>
              </Pressable>
              {!online_only && enrolled ? (busy[l.id] != null ? <ActivityIndicator accessibilityLabel={t("learn.downloading")} /> :
                d ? <Pressable onPress={() => removeDownload(l.id)} accessibilityRole="button" accessibilityLabel={`${t("learn.remove")}: ${l.title}`} hitSlop={10}><Icon name="trash-outline" color={c.muted} /></Pressable>
                  : online ? <Pressable onPress={() => download(l)} accessibilityRole="button" accessibilityLabel={`${t("learn.download")}: ${l.title}`} hitSlop={10}><Icon name="download-outline" color={c.blue} /></Pressable> : null) : null}
            </View>
          );
        })}
      </Card>
    </Screen>
  );
}
