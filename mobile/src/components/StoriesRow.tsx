import { router } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { Avatar, Icon, T } from "./ui";
import type { Story } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useColors } from "@/lib/theme";

/** One compact row above the feed: "Your story" first, then each person or business with a live story. */
export function StoriesRow({ stories, signedIn }: { stories: Story[]; signedIn: boolean }) {
  const c = useColors();
  const t = useT();
  // one bubble per author or business, newest first
  const seen = new Set<string>();
  const firsts = stories.filter((s) => {
    const k = s.company?.id ?? s.author?.id ?? s.id;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16, paddingVertical: 10 }}
      accessibilityLabel={t.lang === "fr" ? "Stories de la communauté" : "Community Stories"}>
      {signedIn ? (
        <Pressable onPress={() => router.push("/stories/new")} accessibilityRole="button" accessibilityLabel={t("story.new")} style={{ alignItems: "center", width: 64, gap: 4 }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: "center", justifyContent: "center" }}>
            <Icon name="add" size={26} color={c.blue} />
          </View>
          <T v="small" lines={1}>{t("home.yourStory")}</T>
        </Pressable>
      ) : null}
      {firsts.map((s) => {
        const name = s.company?.name ?? s.author?.full_name ?? "";
        return (
          <Pressable key={s.id} onPress={() => router.push(`/stories/${s.id}`)} accessibilityRole="button" accessibilityLabel={name} style={{ alignItems: "center", width: 64, gap: 4 }}>
            <View style={{ padding: 2, borderRadius: 32, borderWidth: 2, borderColor: c.red }}>
              <Avatar uri={s.company?.logo_url ?? s.author?.avatar_url} name={name} size={50} />
            </View>
            <T v="small" lines={1}>{name.split(" ")[0]}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
