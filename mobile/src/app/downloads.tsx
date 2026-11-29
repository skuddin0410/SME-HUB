import { Stack, router } from "expo-router";
import { Pressable } from "react-native";
import { Card, Empty, Icon, ListItem, Screen, T } from "@/components/ui";
import { bytes } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { removeDownload, useOffline } from "@/lib/offline";
import { useColors } from "@/lib/theme";

/** Everything downloaded, with its size and a remove button. */
export default function Downloads() {
  const t = useT();
  const c = useColors();
  const downloads = Object.values(useOffline((s) => s.downloads)).sort((a, b) => a.courseTitle.localeCompare(b.courseTitle));
  const total = downloads.reduce((n, d) => n + d.bytes, 0);
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("downloads.title") }} />
      {!downloads.length ? <Empty text={t("downloads.none")} /> : <T v="small">{t("downloads.total", { size: bytes(total) })}</T>}
      {downloads.length ? (
        <Card>
          {downloads.map((d) => (
            <ListItem key={d.lessonId} icon={d.type === "video" ? "play-circle-outline" : "document-text-outline"} title={d.title} sub={`${d.courseTitle} · ${bytes(d.bytes)}`}
              onPress={() => router.push(`/courses/${d.courseSlug}/learn/${d.lessonId}`)}
              right={<Pressable onPress={() => removeDownload(d.lessonId)} accessibilityRole="button" accessibilityLabel={`${t("learn.remove")}: ${d.title}`} hitSlop={10}>
                <Icon name="trash-outline" color={c.muted} /></Pressable>} />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
