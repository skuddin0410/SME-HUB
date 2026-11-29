import NetInfo from "@react-native-community/netinfo";
import { useEffect, useState } from "react";

/** Whether the phone has a working internet connection right now (updates as it changes). */
export function useIsOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => NetInfo.addEventListener((s) => setOnline(Boolean(s.isConnected) && s.isInternetReachable !== false)), []);
  return online;
}
