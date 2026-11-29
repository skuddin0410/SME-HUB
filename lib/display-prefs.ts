/** Update 61: Settings › Display. Saved on this device (browser storage), like the existing light/dark switch. */
import { THEME_KEY } from "@/lib/theme";

export const AUTOPLAY_KEY = "smbhub.autoplay";
export type ThemeChoice = "light" | "dark" | "device";

export function readTheme(): ThemeChoice {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "dark" || t === "light" ? t : "device";
  } catch {
    return "device";
  }
}
export function applyTheme(t: ThemeChoice) {
  try {
    if (t === "device") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, t);
  } catch {}
  const dark = t === "dark" || (t === "device" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** On unless the member switched it off on this device. */
export function readAutoplay(): boolean {
  try {
    return localStorage.getItem(AUTOPLAY_KEY) !== "off";
  } catch {
    return true;
  }
}
export function saveAutoplay(on: boolean) {
  try {
    localStorage.setItem(AUTOPLAY_KEY, on ? "on" : "off");
  } catch {}
}
