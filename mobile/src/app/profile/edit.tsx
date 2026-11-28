import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, router, usePreventRemove } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { Avatar, Banner, Icon, Loading, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { inLang } from "@/lib/messages-fr";
import { AVAILABILITY, INDUSTRIES, LIMITS, SELF_TYPES, SOCIAL_NETWORKS, TEAM_SIZES, type ProfileEdit } from "@/lib/profile-rules";
import { FONT, useColors } from "@/lib/theme";

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.card, paddingHorizontal: 16, paddingVertical: 16, gap: 14 }}>
      <T v="h2" style={{ fontSize: 18 }}>{title}</T>
      {children}
    </View>
  );
}

/** A labelled box like LinkedIn's edit forms: small grey label, value underneath, a count when there's a limit. */
function Input({ label, value, onChange, hint, multiline, max, keyboard, required }:
  { label: string; value: string; onChange: (s: string) => void; hint?: string; multiline?: boolean; max?: number; keyboard?: "email-address" | "phone-pad" | "url" | "number-pad"; required?: boolean }) {
  const c = useColors();
  return (
    <View style={{ gap: 4 }}>
      <T v="small" style={{ fontSize: 13 }}>{label}{required ? " *" : ""}</T>
      <TextInput value={value} onChangeText={(s) => onChange(max ? s.slice(0, max) : s)} placeholder={hint} placeholderTextColor={c.muted} multiline={multiline}
        keyboardType={keyboard} autoCapitalize={keyboard ? "none" : "sentences"} accessibilityLabel={label} maxFontSizeMultiplier={2}
        style={{ minHeight: multiline ? 120 : 44, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10,
          color: c.ink, fontFamily: FONT.body, fontSize: 15, backgroundColor: c.field, textAlignVertical: multiline ? "top" : "center" }} />
      {max && max >= 60 && (multiline || value.length > max * 0.8) ? <T v="small" style={{ textAlign: "right", fontSize: 11 }}>{value.length}/{max}</T> : null}
    </View>
  );
}

/** Choices shown as tappable pills (team size, profile type, availability). */
function Choice({ options, value, onChange, many }: { options: readonly (readonly [string, string])[]; value: string[]; onChange: (v: string[]) => void; many?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([k, label]) => {
        const on = value.includes(k);
        return (
          <Pressable key={k} onPress={() => onChange(many ? (on ? value.filter((x) => x !== k) : [...value, k]) : on ? [] : [k])}
            accessibilityRole={many ? "checkbox" : "radio"} accessibilityState={{ checked: on }}
            style={{ minHeight: 34, paddingHorizontal: 14, justifyContent: "center", borderRadius: 17, borderWidth: 1.2,
              borderColor: on ? c.ok : c.muted, backgroundColor: on ? c.ok : c.card, flexDirection: "row", gap: 4, alignItems: "center" }}>
            {on ? <Icon name="checkmark" size={15} color="#FFFFFF" /> : null}
            <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: FONT.semi, fontSize: 14, color: on ? "#FFFFFF" : c.muted }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A list of short skills: type one, tap Add (or return), remove with the ✕. */
function Tags({ label, hint, items, onChange, tone }: { label: string; hint: string; items: string[]; onChange: (v: string[]) => void; tone: "help" | "need" }) {
  const c = useColors();
  const t = useT();
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim().slice(0, LIMITS.item);
    if (v && !items.includes(v) && items.length < LIMITS.items) onChange([...items, v]);
    setDraft("");
  };
  const [bg, fg] = tone === "help" ? [c.okBg, c.ok] : [c.blush, c.redInk];
  return (
    <View style={{ gap: 8 }}>
      <T v="label" style={{ fontSize: 15 }}>{label}</T>
      {items.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {items.map((x) => (
            <Pressable key={x} onPress={() => onChange(items.filter((y) => y !== x))} accessibilityRole="button" accessibilityLabel={`${t("ed.remove")} ${x}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 14, paddingStart: 12, paddingEnd: 8, paddingVertical: 6, backgroundColor: bg }}>
              <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: FONT.semi, fontSize: 13, color: fg }}>{x}</Text>
              <Icon name="close" size={14} color={fg} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {items.length < LIMITS.items ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={add} placeholder={hint} placeholderTextColor={c.muted} returnKeyType="done" accessibilityLabel={label}
            style={{ flex: 1, minHeight: 42, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 12, color: c.ink, fontFamily: FONT.body, fontSize: 14, backgroundColor: c.field }} />
          <Pressable onPress={add} disabled={!draft.trim()} accessibilityRole="button" accessibilityLabel={`${t("ed.addItem")}: ${label}`}
            style={{ minHeight: 42, paddingHorizontal: 14, borderRadius: 21, borderWidth: 1.2, borderColor: c.blue, alignItems: "center", justifyContent: "center", opacity: draft.trim() ? 1 : 0.4 }}>
            <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: c.blue }}>+ {t("ed.addItem")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Edit profile, inside the app (no trip to the website). The same fields, rules and tables as the website's
 * Edit profile page: photo and cover, intro, about, what you help with and need, details, experience, contact,
 * social links and availability. Saves in one tap and goes back to the profile.
 */
export default function EditProfile() {
  const c = useColors();
  const t = useT();
  const { me } = useAuth();
  const [f, setF] = useState<ProfileEdit | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"" | "avatar" | "header">("");
  const [error, setError] = useState("");
  const [pickIndustry, setPickIndustry] = useState(false);

  useEffect(() => { if (me) api.myProfileEdit(me.id).then(setF).catch(() => setError(t("common.error"))); }, [me?.id]);
  // ask before leaving with unsaved changes
  // leaving with unsaved changes (back arrow, swipe or the phone's back button): ask first, inside the app
  const [ask, setAsk] = useState(false);
  usePreventRemove(dirty, () => setAsk(true));
  const leave = () => { setAsk(false); setDirty(false); setTimeout(() => router.back(), 0); };

  if (!f) return <View style={{ flex: 1, backgroundColor: c.sep }}>{error ? <View style={{ padding: 16 }}><Banner kind="warn" text={error} /></View> : <Loading />}</View>;

  const set = <K extends keyof ProfileEdit>(k: K, v: ProfileEdit[K]) => { setF({ ...f, [k]: v }); setDirty(true); setError(""); };
  const pick = async (kind: "avatar" | "header") => {
    if (!me) return;
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85, allowsEditing: true, aspect: kind === "avatar" ? [1, 1] : [4, 1] });
    if (r.canceled || !r.assets[0]) return;
    setUploading(kind);
    try {
      const url = await api.uploadImage(me.id, r.assets[0].uri, r.assets[0].mimeType ?? "image/jpeg", kind);
      set(kind === "avatar" ? "avatar_url" : "cover_url", url);
    } catch (e) { setError(inLang((e as Error).message, t.lang) || t("common.error")); }
    setUploading("");
  };
  const save = async () => {
    if (!me || busy) return;
    setBusy(true); setError("");
    try {
      const problem = await api.saveProfile(me.id, f);
      if (problem) { setError(inLang(problem, t.lang)); setBusy(false); return; }
      setDirty(false);
      setTimeout(() => router.back(), 0);   // after the "unsaved changes" guard has switched off
    } catch { setError(t("common.error")); }
    setBusy(false);
  };
  const history = f.history;
  const setRole = (i: number, k: "role" | "org" | "years", v: string) => set("history", history.map((h, j) => (j === i ? { ...h, [k]: v.slice(0, k === "years" ? 40 : 80) } : h)));
  const lockedType = !SELF_TYPES.some(([k]) => k === f.profile_type);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.sep }} keyboardVerticalOffset={90}>
      <Stack.Screen options={{
        title: t("ed.title"),
        headerRight: () => (
          <Pressable onPress={save} disabled={busy} accessibilityRole="button" accessibilityLabel={t("ed.save")} hitSlop={10} style={{ paddingHorizontal: 6 }}>
            {busy ? <ActivityIndicator color={c.blue} /> : <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: c.blue }}>{t("ed.save")}</Text>}
          </Pressable>
        ),
      }} />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {error ? <View style={{ padding: 12, paddingBottom: 0 }}><Banner kind="warn" text={error} /></View> : null}

        {/* photo and cover */}
        <View style={{ backgroundColor: c.card, paddingBottom: 14 }}>
          <Pressable onPress={() => pick("header")} accessibilityRole="button" accessibilityLabel={t("ed.cover")}>
            {f.cover_url ? <Image source={{ uri: f.cover_url }} style={{ width: "100%", aspectRatio: 3.2, backgroundColor: c.blush }} contentFit="cover" accessible={false} />
              : <View style={{ width: "100%", aspectRatio: 3.2, backgroundColor: c.blush }} />}
            <View style={{ position: "absolute", top: 10, end: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: c.card, alignItems: "center", justifyContent: "center" }}>
              {uploading === "header" ? <ActivityIndicator color={c.blue} /> : <Icon name="camera" size={18} color={c.blue} />}
            </View>
          </Pressable>
          <View style={{ paddingHorizontal: 16, flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: -46 }}>
            <Pressable onPress={() => pick("avatar")} accessibilityRole="button" accessibilityLabel={t("ed.photo")}
              style={{ borderRadius: 56, borderWidth: 4, borderColor: c.card, backgroundColor: c.card }}>
              <Avatar uri={f.avatar_url} name={f.full_name} size={96} />
              <View style={{ position: "absolute", bottom: 2, end: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: c.blue, borderWidth: 2, borderColor: c.card, alignItems: "center", justifyContent: "center" }}>
                {uploading === "avatar" ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Icon name="camera" size={15} color="#FFFFFF" />}
              </View>
            </Pressable>
            <Pressable onPress={() => pick("avatar")} accessibilityRole="button" style={{ paddingBottom: 10 }}>
              <T v="label" style={{ color: c.blue }}>{t("ed.photo")}</T>
            </Pressable>
          </View>
        </View>

        <Section title={t("ed.intro")}>
          <Input label={t("ed.name")} value={f.full_name} onChange={(s) => set("full_name", s)} max={LIMITS.name} required />
          <Input label={t("ed.headline")} value={f.headline} onChange={(s) => set("headline", s)} hint={t("ed.headlineHint")} max={LIMITS.headline} />
          <Input label={t("ed.city")} value={f.location} onChange={(s) => set("location", s)} hint="Toronto, ON" max={LIMITS.location} />
          <Input label={t("ed.website")} value={f.website} onChange={(s) => set("website", s)} hint="yourbusiness.ca" keyboard="url" max={LIMITS.website} />
        </Section>

        <Section title={t("ed.about")}>
          <Input label={t("ed.about")} value={f.bio} onChange={(s) => set("bio", s)} hint={t("ed.aboutHint")} multiline max={LIMITS.bio} />
        </Section>

        <Section title={`${t("ed.helps")} · ${t("ed.needs")}`}>
          <Tags label={t("ed.helps")} hint={t("ed.helpsHint")} items={f.helps} onChange={(v) => set("helps", v)} tone="help" />
          <Tags label={t("ed.needs")} hint={t("ed.needsHint")} items={f.needs} onChange={(v) => set("needs", v)} tone="need" />
        </Section>

        <Section title={t("ed.details")}>
          {!lockedType ? (
            <View style={{ gap: 6 }}>
              <T v="small" style={{ fontSize: 13 }}>{t("ed.type")}</T>
              <Choice options={SELF_TYPES} value={[f.profile_type]} onChange={(v) => v[0] && set("profile_type", v[0])} />
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            <T v="small" style={{ fontSize: 13 }}>{t("ed.industry")}</T>
            <Pressable onPress={() => setPickIndustry((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: pickIndustry }}
              style={{ minHeight: 44, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", backgroundColor: c.field }}>
              <T style={{ flex: 1, color: f.industry ? c.ink : c.muted }}>{f.industry || t("ed.pick")}</T>
              <Icon name={pickIndustry ? "chevron-up" : "chevron-down"} size={18} color={c.muted} />
            </Pressable>
            {pickIndustry ? (
              <ScrollView nestedScrollEnabled style={{ maxHeight: 260, borderWidth: 1, borderColor: c.line, borderRadius: 6 }}>
                {INDUSTRIES.map((x) => (
                  <Pressable key={x} onPress={() => { set("industry", x); setPickIndustry(false); }} accessibilityRole="radio" accessibilityState={{ checked: f.industry === x }}
                    style={{ minHeight: 42, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line,
                      backgroundColor: f.industry === x ? c.unreadBg : c.card }}>
                    <T style={{ flex: 1, fontSize: 14, color: c.ink }}>{x}</T>
                    {f.industry === x ? <Icon name="checkmark" size={18} color={c.blue} /> : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
          <Input label={t("ed.founded")} value={f.founded} onChange={(s) => set("founded", s.replace(/[^0-9]/g, ""))} hint="2012" keyboard="number-pad" max={4} />
          <View style={{ gap: 6 }}>
            <T v="small" style={{ fontSize: 13 }}>{t("ed.team")}</T>
            <Choice options={TEAM_SIZES.map((x) => [x, x] as const)} value={[f.team]} onChange={(v) => set("team", v[0] ?? "")} />
          </View>
        </Section>

        <Section title={t("ed.experience")}>
          {history.map((h, i) => (
            <View key={i} style={{ gap: 8, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
              <Input label={t("ed.role")} value={h.role} onChange={(s) => setRole(i, "role", s)} hint="Owner" />
              <Input label={t("ed.org")} value={h.org} onChange={(s) => setRole(i, "org", s)} />
              <Input label={t("ed.years")} value={h.years} onChange={(s) => setRole(i, "years", s)} hint="2019 – now" />
              <Pressable onPress={() => set("history", history.filter((_, j) => j !== i))} accessibilityRole="button" style={{ alignSelf: "flex-start", flexDirection: "row", gap: 4, alignItems: "center" }}>
                <Icon name="trash-outline" size={16} color={c.red} /><T v="label" style={{ color: c.red }}>{t("ed.remove")}</T>
              </Pressable>
            </View>
          ))}
          {history.length < LIMITS.history ? (
            <Pressable onPress={() => set("history", [...history, { role: "", org: "", years: "" }])} accessibilityRole="button" style={{ flexDirection: "row", gap: 6, alignItems: "center", minHeight: 40 }}>
              <Icon name="add-circle-outline" size={20} color={c.blue} /><T v="label" style={{ color: c.blue, fontSize: 15 }}>{t("ed.addRole")}</T>
            </Pressable>
          ) : null}
        </Section>

        <Section title={t("ed.contact")}>
          <Input label={t("ed.email")} value={f.email} onChange={(s) => set("email", s)} keyboard="email-address" hint="you@yourbusiness.ca" max={120} />
          <Input label={t("ed.phone")} value={f.phone} onChange={(s) => set("phone", s)} keyboard="phone-pad" hint="416 555 0123" max={25} />
          <T v="label" style={{ fontSize: 15, marginTop: 4 }}>{t("ed.social")}</T>
          {SOCIAL_NETWORKS.map(([k, label]) => (
            <Input key={k} label={label} value={f.social[k] ?? ""} onChange={(s) => set("social", { ...f.social, [k]: s })} keyboard="url" hint={`${k === "x" ? "x" : k}.com/yourname`} max={200} />
          ))}
        </Section>

        <Section title={t("ed.availability")}>
          <Choice many options={AVAILABILITY.map((x) => [x, x] as const)} value={f.availability} onChange={(v) => set("availability", v)} />
        </Section>

        <View style={{ padding: 16, gap: 12 }}>
          <Pressable onPress={save} disabled={busy} accessibilityRole="button" accessibilityLabel={t("ed.save")}
            style={({ pressed }) => ({ minHeight: 48, borderRadius: 24, backgroundColor: c.blue, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: "#FFFFFF" }}>{t("ed.save")}</Text>}
          </Pressable>
          <T v="small" style={{ textAlign: "center" }}>{t("ed.privacy")}</T>
        </View>
      </ScrollView>
      {ask ? <ConfirmSheet title={t("ed.unsaved")} yes={t("ed.leave")} no={t("ed.stay")} onYes={leave} onNo={() => setAsk(false)} /> : null}
    </KeyboardAvoidingView>
  );
}
