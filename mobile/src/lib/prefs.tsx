import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** Choices kept on this phone only: light or dark, and the app's language (the account's language is on the website). */
export type Prefs = { theme: "system" | "light" | "dark"; lang: "en" | "fr" };
const KEY = "smehub.prefs.v1";
const phoneLang = (): "en" | "fr" => (getLocales()[0]?.languageCode === "fr" ? "fr" : "en");

const Ctx = createContext<Prefs & { set: (p: Partial<Prefs>) => void }>({ theme: "system", lang: "en", set: () => {} });

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>({ theme: "system", lang: phoneLang() });
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => v && setPrefs((p) => ({ ...p, ...JSON.parse(v) })));
  }, []);
  const value = useMemo(() => ({
    ...prefs,
    set: (p: Partial<Prefs>) => setPrefs((cur) => {
      const next = { ...cur, ...p };
      AsyncStorage.setItem(KEY, JSON.stringify(next));
      return next;
    }),
  }), [prefs]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAppPrefs = () => useContext(Ctx);
