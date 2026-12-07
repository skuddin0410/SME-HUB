import { useColorScheme } from "react-native";
import { useAppPrefs } from "./prefs";

/** SMB Circle brand colours (Brand guidelines, section 4). Dark mode values match the website's dark mode. */
export const LIGHT = {
  bg: "#F4F2EE", card: "#FFFFFF", ink: "#18181B", text: "#3F3F46", muted: "#52525B", line: "#E5E5E8",
  red: "#D42A2A", redInk: "#8E1717", blush: "#FBE3E3", blue: "#2563EB", onBlue: "#FFFFFF", field: "#FFFFFF",
  ok: "#17552F", okBg: "#DDF3E4", warnBg: "#FFF0D1", warn: "#6B4300",
  search: "#F1F2F6", unreadBg: "#EEF3FD", sep: "#F4F5F8", track: "#EEF0F4", bubble: "#F1F2F6", blueSoft: "#EAF0FF",
};
export const DARK: typeof LIGHT = {
  bg: "#101319", card: "#191D26", ink: "#F1F2F5", text: "#D4D7DE", muted: "#A9AFBC", line: "#2C3240",
  red: "#E24B4B", redInk: "#FFB4B4", blush: "#3A1F22", blue: "#9DB5FF", onBlue: "#101319", field: "#101319",
  ok: "#9BE3B4", okBg: "#16301F", warnBg: "#33280F", warn: "#F4CF86",
  search: "#262C38", unreadBg: "#1C2536", sep: "#0B0E13", track: "#222834", bubble: "#232937", blueSoft: "#1C2742",
};
export type Colors = typeof LIGHT;

/** Post type labels: always dark text on its light tint. */
export const POST_TINT: Record<string, [string, string]> = {
  offer: ["#DDF3E4", "#17552F"], question: ["#E2E9FF", "#1B3690"], win: ["#FFF0D1", "#6B4300"],
  hiring: ["#EFE3FA", "#55237F"], intro: ["#ECEAE4", "#3A3F4A"],
};

/** Fonts are sized in points and grow with the phone's text-size setting (allowFontScaling stays on). */
export const FONT = {
  head: "PlusJakartaSans_700Bold",
  body: "Inter_400Regular",
  semi: "Inter_600SemiBold",
};
export const SIZE = { title: 24, h2: 18, body: 15, small: 13, tiny: 12 };
export const RADIUS = { card: 18, button: 12, pill: 999 };
export const SPACE = (n: number) => n * 4;

export function useColors(): Colors {
  const system = useColorScheme();
  const { theme } = useAppPrefs();
  const mode = theme === "system" ? system : theme;
  return mode === "dark" ? DARK : LIGHT;
}
