import { STRINGS, type StringKey } from "@/i18n/strings";
import { useAppPrefs } from "./prefs";

export type Lang = "en" | "fr";

export function translate(lang: Lang, key: StringKey, vars?: Record<string, string | number>) {
  let s: string = STRINGS[key][lang === "fr" ? 1 : 0];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function useT() {
  const { lang } = useAppPrefs();
  return Object.assign((key: StringKey, vars?: Record<string, string | number>) => translate(lang, key, vars), { lang });
}
