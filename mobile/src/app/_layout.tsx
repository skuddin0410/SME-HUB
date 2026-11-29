import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { useFonts } from "expo-font";
import { Stack, router, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SheetHost } from "@/components/SheetHost";
import { AuthProvider, useAuth } from "@/lib/auth";
import { needsFinish } from "@/lib/social";
import { useT } from "@/lib/i18n";
import { MobileSettingsProvider } from "@/lib/mobile-context";
import { loadOffline, syncProgress } from "@/lib/offline";
import { PrefsProvider, useAppPrefs } from "@/lib/prefs";
import { listenForTaps, setupChannels } from "@/lib/push";
import { FONT, useColors } from "@/lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { ready, session } = useAuth();
  const segments = useSegments();
  const c = useColors();
  const t = useT();
  const system = useColorScheme();
  const { theme } = useAppPrefs();
  const dark = (theme === "system" ? system : theme) === "dark";

  useEffect(() => { SystemUI.setBackgroundColorAsync(c.bg).catch(() => {}); }, [c.bg]);
  useEffect(() => {
    setupChannels({ messages: t("notif.messages"), replies: t("notif.replies"), events: t("notif.events"), learning: t("notif.learning") }).catch(() => {});
  }, [t.lang]);
  useEffect(() => {
    if (!ready) return;
    SplashScreen.hideAsync().catch(() => {});
    if (!session && segments[0] !== "sign-in" && segments[0] !== "browse") router.replace("/sign-in");
  }, [ready, session]);
  // Google, LinkedIn and Apple members give the sign-up form's details once before using the Hub (as on the website)
  const top = segments[0];
  useEffect(() => {
    if (!ready || !session || !needsFinish(session.user)) return;
    if (top !== "finish" && top !== "auth") router.replace("/finish");
  }, [ready, session, top]);
  // taps on notifications (including the one that opened the app) wait until the session is back,
  // so the screen they open loads under the member's own access rules
  useEffect(() => {
    if (!ready || !session) return;
    syncProgress();
    return listenForTaps();
  }, [ready, Boolean(session)]);

  const header = { headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink, headerShadowVisible: true,
    headerTitleStyle: { fontFamily: FONT.head, fontSize: 17 }, headerBackButtonDisplayMode: "minimal" as const, contentStyle: { backgroundColor: c.bg } };
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={header}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false, animation: "fade" }} />
        <Stack.Screen name="finish" options={{ headerShown: false, animation: "fade", gestureEnabled: false }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false, animation: "none" }} />
        <Stack.Screen name="compose" options={{ presentation: "fullScreenModal", headerShown: false, title: t("compose.title") }} />
        <Stack.Screen name="search" options={{ title: t("top.search") }} />
        <Stack.Screen name="messages/index" options={{ title: t("msg.title") }} />
        <Stack.Screen name="more" options={{ title: t.lang === "fr" ? "Moi" : "Me" }} />
        <Stack.Screen name="stories/new" options={{ presentation: "modal", title: t("story.new") }} />
        <Stack.Screen name="stories/[id]" options={{ presentation: "fullScreenModal", headerShown: false }} />
      </Stack>
      <SheetHost />
    </>
  );
}

export default function Root() {
  const [fonts] = useFonts({ PlusJakartaSans_700Bold, Inter_400Regular, Inter_600SemiBold });
  useEffect(() => { loadOffline(); }, []);
  if (!fonts) return null;
  return (
    <SafeAreaProvider>
      <PrefsProvider>
        <AuthProvider>
          <MobileSettingsProvider>
            <Gate />
          </MobileSettingsProvider>
        </AuthProvider>
      </PrefsProvider>
    </SafeAreaProvider>
  );
}
