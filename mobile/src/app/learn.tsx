import { Image } from "expo-image";
import { Stack, router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { Banner, Button, Card, Empty, Loading, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { useOffline, useOnline } from "@/lib/offline";
import { useColors } from "@/lib/theme";

type Row = api.Enrolment & { progress: { done: number; total: number } };

/** Courses (from More): opens on the member's current course with one clear "Continue learning" action. */
export default function Learn() {
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const online = useOnline();
  const downloads = useOffline((s) => s.downloads);
  const [rows, setRows] = useState<Row[] | null>(null);

  useFocusEffect(useCallback(() => {
    if (!me) return;
    (async () => {
      try {
        const list = await api.myLearning(me.id);
        setRows(await Promise.all(list.map(async (e) => ({ ...e, progress: await api.courseProgress(e.course_id).catch(() => ({ done: 0, total: 0 })) }))));
      } catch { setRows((r) => r ?? []); }
    })();
  }, [me?.id]));

  const offlineCourses = Object.values(downloads).reduce<Record<string, string>>((a, d) => ({ ...a, [d.courseSlug]: d.courseTitle }), {});
  const current = rows?.find((r) => !r.completed_at) ?? rows?.[0];
  const open = (r: Row) => r.course && router.push(r.last_lesson_id ? `/courses/${r.course.slug}/learn/${r.last_lesson_id}` : `/courses/${r.course.slug}`);

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("tab.learn") }} />
      {!online ? <Banner text={t("common.offline")} /> : null}
      {rows === null && online ? <Loading /> : null}
      {current?.course ? (
        <Card style={{ borderColor: c.blue, borderWidth: 1.5 }}>
          {api.coverUrl(current.course.cover_url) ? <Image source={{ uri: api.coverUrl(current.course.cover_url)! }} style={{ width: "100%", aspectRatio: 2, borderRadius: 12, backgroundColor: c.line }} contentFit="cover" accessible={false} /> : null}
          <T v="small">{t("learn.continue")}</T>
          <T v="h2">{current.course.title}</T>
          <View style={{ height: 8, backgroundColor: c.line, borderRadius: 4, overflow: "hidden" }}
            accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: current.progress.total, now: current.progress.done }}>
            <View style={{ width: `${current.progress.total ? (100 * current.progress.done) / current.progress.total : 0}%`, height: 8, backgroundColor: c.blue }} />
          </View>
          <T v="small">{t("learn.progress", { d: current.progress.done, t: current.progress.total })}</T>
          <Button title={t("learn.continue")} icon="play" onPress={() => open(current)} />
        </Card>
      ) : rows && online ? (
        <Empty text={t("learn.none")} action={<Button kind="secondary" title={t("learn.browse")} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/courses`)} />} />
      ) : null}
      {rows && rows.length > 1 ? <T v="h2">{t("learn.myCourses")}</T> : null}
      {rows?.filter((r) => r !== current).map((r) => r.course && (
        <Card key={r.course_id} onPress={() => open(r)} label={r.course.title}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            {api.coverUrl(r.course.cover_url) ? <Image source={{ uri: api.coverUrl(r.course.cover_url)! }} style={{ width: 96, height: 54, borderRadius: 8, backgroundColor: c.line }} contentFit="cover" accessible={false} /> : null}
            <View style={{ flex: 1 }}>
              <T v="label">{r.course.title}</T>
              <T v="small">{r.completed_at ? t("learn.certificate") : t("learn.progress", { d: r.progress.done, t: r.progress.total })}</T>
            </View>
          </View>
        </Card>
      ))}
      {!online && Object.keys(offlineCourses).length ? Object.entries(offlineCourses).map(([slug, title]) => (
        <Card key={slug} onPress={() => router.push(`/courses/${slug}`)} label={title}><T v="label">{title}</T><T v="small">{t("learn.downloaded")}</T></Card>
      )) : null}
      <Button kind="secondary" icon="download-outline" title={t("more.downloads")} onPress={() => router.push("/downloads")} />
    </Screen>
  );
}
