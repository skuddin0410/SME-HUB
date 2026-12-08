import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { Banner, Button, Card, Empty, LoadFailed, Loading, Screen, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { useMobileSettings } from "@/lib/mobile-context";
import { PolicyLinks } from "@/components/PolicyLinks";
import { buy, products, restore, type Priced } from "@/lib/store";

/**
 * Plans bought in the app. The store's own price, billing period and trial are shown before the store's confirmation sheet.
 * Members who already have a plan from the website just use it: nothing to buy here.
 */
export default function Plans() {
  const t = useT();
  const { me, refreshMe } = useAuth();
  const { storeEnabled } = useMobileSettings();
  const [list, setList] = useState<Priced[] | null>(storeEnabled ? null : []);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); if (storeEnabled) products().then(setList).catch(() => setFailed(true)); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(load, [storeEnabled]);

  const storeName = Platform.OS === "ios" ? "App Store" : "Google Play";
  const has = me && me.plan && me.plan !== "free";
  const go = async (p: Priced) => {
    if (!me) return;
    setBusy(p.id); setMsg(null);
    try { await buy(p, me.id); await refreshMe(); setMsg({ kind: "ok", text: t("store.ok") }); }
    catch (e) { setMsg({ kind: "warn", text: (e as Error).message }); }
    setBusy(null);
  };
  const doRestore = async () => {
    setBusy("restore"); setMsg(null);
    const n = await restore().catch(() => 0);
    await refreshMe();
    setMsg({ kind: n ? "ok" : "warn", text: n ? t("store.restored") : t("store.none") });
    setBusy(null);
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("store.title") }} />
      {has ? <Banner kind="ok" text={t("store.already", { plan: me!.plan === "advisor" ? "SMB Circle Advisor" : "Plus" })} /> : null}
      {failed ? <LoadFailed onRetry={load} pad={false} /> : list === null ? <Loading /> : !list.length ? <Empty text={t("common.empty")} /> : !has ? list.filter((p) => p.kind === "plan").map((p) => (
        <Card key={p.id}>
          <T v="h2">{p.plan === "advisor" ? "SMB Circle Advisor" : "Plus"}</T>
          <T v="label">{p.trialDays ? `${t("store.trial", { n: p.trialDays })} ` : ""}{p.price} / {t(p.period === "year" ? "store.year" : "store.month")}</T>
          <T v="small">{t("store.terms", { price: p.price, period: t(p.period === "year" ? "store.year" : "store.month"), store: storeName })}</T>
          <Button title={t("store.buy")} onPress={() => go(p)} busy={busy === p.id} disabled={!!busy} />
        </Card>
      )) : null}
      {msg ? <Banner kind={msg.kind} text={msg.text} /> : null}
      <Button kind="ghost" title={t("store.restore")} onPress={doRestore} busy={busy === "restore"} />
      <T v="small" style={{ textAlign: "center" }}>{t("pol.plans", { store: storeName })}</T>
      <PolicyLinks keys={["terms", "privacy", "membership"]} />
    </Screen>
  );
}
