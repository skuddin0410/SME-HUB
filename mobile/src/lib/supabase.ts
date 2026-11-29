import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";

/**
 * The sign-in session is kept in the phone's secure storage (Keychain / Keystore). Secure storage holds small values
 * only, so a long session is split into pieces. On the web preview it falls back to the browser's storage.
 */
const PIECE = 1800;
const secure = {
  async getItem(key: string) {
    const n = Number(await SecureStore.getItemAsync(`${key}.n`));
    if (!n) return null;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.some((p) => p == null) ? null : parts.join("");
  },
  async setItem(key: string, value: string) {
    const parts = value.match(new RegExp(`.{1,${PIECE}}`, "gs")) ?? [""];
    await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${key}.${i}`, p)));
    await SecureStore.setItemAsync(`${key}.n`, String(parts.length));
  },
  async removeItem(key: string) {
    const n = Number(await SecureStore.getItemAsync(`${key}.n`)) || 0;
    await Promise.all([...Array.from({ length: n }, (_, i) => SecureStore.deleteItemAsync(`${key}.${i}`)), SecureStore.deleteItemAsync(`${key}.n`)]);
  },
};

export const supabase = createClient(SUPABASE_URL || "https://not-configured.invalid", SUPABASE_KEY || "not-configured", {
  auth: {
    storage: Platform.OS === "web" ? AsyncStorage : secure,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // Google and LinkedIn return a one-time code (PKCE), never the session itself in the link
    flowType: "pkce",
  },
});

// refresh the session only while the app is on screen
AppState.addEventListener("change", (s) => {
  if (s === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** A public file in the website's media bucket, or a full URL as stored. */
export function mediaUrl(pathOrUrl: string | null | undefined) {
  if (!pathOrUrl) return null;
  if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl;
  return supabase.storage.from("media").getPublicUrl(pathOrUrl).data.publicUrl;
}
