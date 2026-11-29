import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";
import { PolicyLinks } from "@/components/PolicyLinks";
import { Banner, Button, Field, Icon, Screen, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { forgetThisPhone } from "@/lib/push";
import { finishProfile, finishStart, PROVINCES } from "@/lib/social";
import { supabase } from "@/lib/supabase";
import { FONT, RADIUS, useColors } from "@/lib/theme";

/** A tick box with its sentence, read as one control by screen readers. */
function Tick({ on, onChange, text }: { on: boolean; onChange: (v: boolean) => void; text: string }) {
  const c = useColors();
  return (
    <Pressable onPress={() => onChange(!on)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={text}
      style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 4 }}>
      <Icon name={on ? "checkbox" : "square-outline"} size={22} color={on ? c.blue : c.muted} />
      <T v="small" style={{ flex: 1 }}>{text}</T>
    </Pressable>
  );
}

/**
 * Google, LinkedIn and Apple members skip the website's sign-up form, so they give its details here once: the same
 * fields, checks and saving as the website's "Finish your profile" (both use lib/auth/finish.ts on the server).
 */
export default function Finish() {
  const t = useT();
  const c = useColors();
  const { session, refreshMe } = useAuth();
  const start = session ? finishStart(session.user) : { via: "", email: "", first: "", last: "", website: "" };
  const [v, setV] = useState({ first: start.first, last: start.last, business: "", website: start.website, province: "", terms: false, newsletter: false });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((p) => ({ ...p, [k]: val }));

  const go = async () => {
    setNote("");
    setFields({});
    if (!v.first.trim() || !v.last.trim() || !v.business.trim() || !v.province || !v.terms) return setNote(t("finish.missing"));
    setBusy(true);
    const res = await finishProfile(v);
    setBusy(false);
    if (!res.ok) {
      setFields(res.fields ?? {});
      return setNote(res.form ?? (res.fields ? "" : t("finish.failed")));
    }
    await refreshMe();
    router.replace("/");
  };
  const out = async () => {
    await forgetThisPhone();
    await supabase.auth.signOut();
    router.replace("/sign-in");
  };
  // a server message for one field, shown under it
  const err = (k: string) => (fields[k] ? <T v="small" style={{ color: c.red }}>{fields[k]}</T> : null);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Screen edges={["top", "bottom"]} style={{ paddingTop: 32, gap: 16 }}>
        <View style={{ gap: 6 }}>
          <T v="title" role="header">{t("finish.title")}</T>
          <T v="small">{t("finish.lead", { via: start.via, email: start.email })}</T>
        </View>
        <Field label={t("finish.first")} value={v.first} onChange={(s) => set("first", s.slice(0, 40))} autoComplete="given-name" />
        {err("fn")}
        <Field label={t("finish.last")} value={v.last} onChange={(s) => set("last", s.slice(0, 40))} autoComplete="family-name" />
        {err("ln")}
        <View style={{ gap: 4 }}>
          <Field label={t("finish.business")} value={v.business} onChange={(s) => set("business", s.slice(0, 120))} autoComplete="organization" />
          <T v="small">{t("finish.businessHint")}</T>
          {err("bn")}
        </View>
        <Field label={t("finish.website")} value={v.website} onChange={(s) => set("website", s.slice(0, 200))} keyboard="url" autoComplete="url" placeholder="yourbusiness.ca" />
        {err("ws")}
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={t("finish.province")}>
          <T v="label">{t("finish.province")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {PROVINCES.map((p) => {
              const on = v.province === p;
              return (
                <Pressable key={p} onPress={() => set("province", p)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                  style={{ paddingHorizontal: 12, minHeight: 36, justifyContent: "center", borderRadius: RADIUS.pill, borderWidth: 1,
                    borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.card }}>
                  <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 13, color: on ? c.bg : c.ink }}>{p}</Text>
                </Pressable>
              );
            })}
          </View>
          {err("pr")}
        </View>
        <Tick on={v.terms} onChange={(b) => set("terms", b)} text={t("finish.terms")} />
        <PolicyLinks keys={["terms", "guidelines"]} center={false} />
        {err("tm")}
        <Tick on={v.newsletter} onChange={(b) => set("newsletter", b)} text={t("finish.newsletter")} />
        {note ? <Banner kind="warn" text={note} /> : null}
        <Button title={t("finish.go")} onPress={go} busy={busy} />
        <Button kind="ghost" title={t("finish.signout")} onPress={out} disabled={busy} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
