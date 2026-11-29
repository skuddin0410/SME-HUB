/**
 * Push notifications. Permission is asked only when the member turns on a kind they want (Settings > Notifications),
 * never at first launch. A tap opens the exact screen, also after a fresh launch; the screen loads through the
 * database's row rules, so private content is checked again before anything shows.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { Linking, Platform } from "react-native";
import { supabase } from "./supabase";
import { toAppTarget } from "./links";

export const KINDS = ["messages", "replies", "events", "learning"] as const;
export type PushKind = (typeof KINDS)[number];

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function setupChannels(names: Record<PushKind, string>) {
  if (Platform.OS !== "android") return;
  for (const k of KINDS) {
    // eslint-disable-next-line import/namespace -- re-exported by expo-notifications; the type check confirms it
    await Notifications.setNotificationChannelAsync(k, { name: names[k], importance: Notifications.AndroidImportance.DEFAULT });
  }
}

export type PermissionResult = "granted" | "denied" | "unavailable";
/** Asks the phone (once) and registers this phone with the member's account. */
export async function enablePush(lang: "en" | "fr"): Promise<PermissionResult> {
  if (!Device.isDevice || Platform.OS === "web") return "unavailable";
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return "denied";
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  if (!projectId) return "unavailable";
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const { error } = await supabase.rpc("register_push_device", {
    p_token: token, p_platform: Platform.OS === "ios" ? "ios" : "android", p_locale: lang, p_version: Constants.expoConfig?.version ?? "",
  });
  return error ? "unavailable" : "granted";
}
export const openPhoneSettings = () => Linking.openSettings();

/** Opens the screen a notification points to. Unknown paths open the website instead of guessing. */
export function openPath(path: string | undefined) {
  if (!path) return;
  const target = toAppTarget(path);
  if (target) router.push({ pathname: target.pathname as never, params: target.params });
}

/** Listens for taps, including the one that launched the app. Call once the session is restored. */
export function listenForTaps() {
  if (Platform.OS === "web") return () => {};
  const last = Notifications.getLastNotificationResponse();
  if (last) openPath(last.notification.request.content.data?.path as string | undefined);
  const sub = Notifications.addNotificationResponseReceivedListener((r) => openPath(r.notification.request.content.data?.path as string | undefined));
  return () => sub.remove();
}

/** Signing out stops pushes to this phone for that account. */
export async function forgetThisPhone() {
  try {
    if (!Device.isDevice || Platform.OS === "web") return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    if (!projectId) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await supabase.from("push_devices").delete().eq("token", token);
  } catch { /* nothing registered */ }
}
