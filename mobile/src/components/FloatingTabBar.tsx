import type { BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, Text, View } from "react-native";
import { Icon, type IconName, SOFT } from "./ui";
import { FONT, useColors } from "@/lib/theme";

const ICON: Record<string, [IconName, IconName]> = {
  index: ["home-outline", "home"], network: ["people-outline", "people"], maple: ["sparkles-outline", "sparkles"], notifications: ["notifications-outline", "notifications"],
};

/**
 * The bottom bar from the Commi kit SK chose: a floating rounded white bar with the tabs (a small dot under the one
 * you're on, red counts) and, beside it, a round + button for a new post. Tab names stay for screen readers.
 */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const c = useColors();
  const press = (key: string, focused: boolean) => {
    const e = emitter.emit({ type: "tabPress", target: key, canPreventDefault: true });
    if (!focused && !e.defaultPrevented) navigateToTab(key);
  };
  const post = state.routes.find((r) => r.name === "post");
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: c.sep }}>
      <View accessibilityRole="tablist" style={[{ flex: 1, flexDirection: "row", height: 62, borderRadius: 31, backgroundColor: c.card, alignItems: "center", justifyContent: "space-around", paddingHorizontal: 8 }, SOFT]}>
        {state.routes.map((r, i) => {
          if (r.name === "post") return null;
          const focused = i === state.index;
          const o = descriptors[r.key].options;
          const badge = o.tabBarBadge;
          const icon = ICON[r.name] ?? ["ellipse-outline", "ellipse"];
          return (
            <Pressable key={r.key} onPress={() => press(r.key, focused)} accessibilityRole="tab" accessibilityState={{ selected: focused }}
              accessibilityLabel={(o.tabBarAccessibilityLabel ?? o.title ?? r.name) + (badge ? `, ${badge}` : "")}
              style={({ pressed }) => ({ alignItems: "center", justifyContent: "center", width: 56, height: 56, opacity: pressed ? 0.6 : 1 })}>
              <View>
                <Icon name={icon[focused ? 1 : 0]} size={25} color={focused ? c.blue : c.muted} />
                {badge ? (
                  <View style={{ position: "absolute", top: -5, end: -9, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 2, borderColor: c.card }}>
                    <Text allowFontScaling={false} style={{ fontFamily: FONT.semi, fontSize: 10, color: "#FFFFFF" }}>{String(badge)}</Text>
                  </View>
                ) : null}
              </View>
              <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 5, backgroundColor: focused ? c.blue : "transparent" }} />
            </Pressable>
          );
        })}
      </View>
      {post ? (
        <Pressable onPress={() => press(post.key, false)} accessibilityRole="button" accessibilityLabel={descriptors[post.key].options.title ?? "Post"}
          style={({ pressed }) => [{ width: 62, height: 62, borderRadius: 31, backgroundColor: c.blue, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1,
            shadowColor: c.blue, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }]}>
          <Icon name="add" size={32} color="#FFFFFF" />
        </Pressable>
      ) : null}
    </View>
  );
}
