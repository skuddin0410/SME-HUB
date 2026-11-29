import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { afterSignIn, completeFromUrl, needsFinish } from "@/lib/social";
import { useColors } from "@/lib/theme";

/**
 * smehub://auth/callback: where Google and LinkedIn send the member back. Usually the sign-in sheet catches this
 * link itself; on some Android phones the link opens the app instead, so it is finished here too (only once).
 */
export default function AuthCallback() {
  const c = useColors();
  const { code } = useLocalSearchParams<{ code?: string }>();
  useEffect(() => {
    let live = true;
    (async () => {
      const res = code ? await completeFromUrl(`smehub://auth/callback?code=${encodeURIComponent(code)}`) : null;
      if (!live) return;
      if (res?.ok) {
        await afterSignIn();
        router.replace(needsFinish(res.user) ? "/finish" : "/");
      } else router.replace("/sign-in");
    })();
    return () => {
      live = false;
    };
  }, [code]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}>
      <ActivityIndicator color={c.blue} />
    </View>
  );
}
