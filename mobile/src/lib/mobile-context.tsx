import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_MOBILE, normalizeMobile, type MobileSettings } from "./mobile-settings";
import { mobileSettingsRaw } from "./api";

const KEY = "smehub.mobile-settings.v1";
const Ctx = createContext<MobileSettings>(DEFAULT_MOBILE);

/** The team's Mobile app settings: last copy kept on the phone (works offline), refreshed on each launch. */
export function MobileSettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<MobileSettings>(DEFAULT_MOBILE);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => v && setS(normalizeMobile(JSON.parse(v))));
    mobileSettingsRaw().then((raw) => {
      if (!raw) return;
      setS(normalizeMobile(raw));
      AsyncStorage.setItem(KEY, JSON.stringify(raw));
    }).catch(() => {});
  }, []);
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}
export const useMobileSettings = () => useContext(Ctx);
