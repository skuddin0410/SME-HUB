import { Redirect, router } from "expo-router";
import { Button, Empty, Screen } from "@/components/ui";
import { DEMO } from "@/lib/api";
import { useT } from "@/lib/i18n";

export default function NotFound() {
  const t = useT();
  // the sample-data preview can open on its host's own address: start it at Home
  if (DEMO) return <Redirect href="/" />;
  return <Screen><Empty text={t("common.notAvailable")} action={<Button title={t("tab.home")} onPress={() => router.replace("/")} />} /></Screen>;
}
