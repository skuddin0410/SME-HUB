import { Tabs, router } from "expo-router";
import { View } from "react-native";
import { FloatingTabBar } from "@/components/FloatingTabBar";
import { Icon, type IconName } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useMobileSettings } from "@/lib/mobile-context";
import type { TabKey } from "@/lib/mobile-settings";
import { FONT, useColors } from "@/lib/theme";
import { useUnread } from "@/lib/unread";

const FILE: Record<TabKey, string> = { home: "index", network: "network", post: "post", maple: "maple", notifications: "notifications" };
const ICON: Record<TabKey, [IconName, IconName]> = {
  home: ["home-outline", "home"], network: ["people-outline", "people"], post: ["add-circle-outline", "add-circle"],
  maple: ["sparkles-outline", "sparkles"], notifications: ["notifications-outline", "notifications"],
};

/**
 * The bottom bar is the Commi kit's floating bar (components/FloatingTabBar.tsx), with the LinkedIn order: Home, My Network, Post (opens the composer), Maple (the AI assistant)
 * and Notifications. The Hub team can change the order of the four around Post. Messages and Me sit in the top bar.
 */
export default function TabsLayout() {
  const c = useColors();
  const t = useT();
  const { tabs } = useMobileSettings();
  const u = useUnread();
  return (
    <Tabs tabBar={(p) => <FloatingTabBar {...p} />} screenOptions={{
      headerShown: false, tabBarActiveTintColor: c.blue, tabBarInactiveTintColor: c.muted, tabBarShowLabel: false,
      tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 60, paddingTop: 6 },
      tabBarLabelStyle: { fontFamily: FONT.semi, fontSize: 11, marginTop: 1 }, tabBarAllowFontScaling: true,
    }}>
      {tabs.map((k) => (
        <Tabs.Screen key={k} name={FILE[k]}
          listeners={k === "post" ? { tabPress: (e) => { e.preventDefault(); router.push("/compose"); } } : undefined}
          options={{
            title: t(`tab.${k}` as const),
            tabBarAccessibilityLabel: t(`tab.${k}` as const),
            tabBarBadge: k === "notifications" && u.notes ? u.notes : undefined,
            tabBarBadgeStyle: { backgroundColor: c.red, color: "#FFFFFF", fontFamily: FONT.semi, fontSize: 10 },
            tabBarIcon: ({ focused, color }) => (
              k === "post" ? (
                <View style={{ width: 44, height: 32, borderRadius: 12, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="add" color="#FFFFFF" size={24} />
                </View>
              ) : <Icon name={ICON[k][focused ? 1 : 0]} color={color as string} size={26} />
            ),
          }} />
      ))}
    </Tabs>
  );
}
