import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, router, useLocalSearchParams, usePreventRemove } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { Avatar, Banner, Icon, type IconName, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { markFeedChanged } from "@/lib/feed-signal";
import { useT } from "@/lib/i18n";
import { inLang } from "@/lib/messages-fr";
import { DEFAULT_POST_SETTINGS, KINDS, POST_LIMITS, type Audience, type Kind } from "@/lib/post-rules";
import { FONT, POST_TINT, useColors } from "@/lib/theme";

type Photo = { uri: string; mime: string };
/** The writing area has no box around it, as on LinkedIn (browsers would otherwise draw a focus outline). */
const NO_OUTLINE = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as object;
const AUD: Record<Audience, IconName> = { public: "earth", members: "people", connections: "person-add" };
const DAYS: [number, "np.day" | "np.days" | "np.week"][] = [[1, "np.day"], [3, "np.days"], [7, "np.week"], [14, "np.days"]];

/** A tool along the bottom bar: Photo, Camera, Poll, Ask anonymously. */
function Tool({ icon, label, onPress, on, disabled }: { icon: IconName; label: string; onPress: () => void; on?: boolean; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: Boolean(on), disabled: Boolean(disabled) }} hitSlop={6}
      style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.unreadBg : "transparent", opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={23} color={on ? c.blue : c.muted} />
    </Pressable>
  );
}

/** One choice in the Post settings panel: a round mark, an icon or photo, a name and a line under it. */
function Option({ on, onPress, title, sub, left }: { on: boolean; onPress: () => void; title: string; sub?: string; left: ReactNode }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, opacity: pressed ? 0.7 : 1 })}>
      {left}
      <View style={{ flex: 1 }}><T v="label" style={{ fontSize: 15 }}>{title}</T>{sub ? <T v="small">{sub}</T> : null}</View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.ok : c.muted, alignItems: "center", justifyContent: "center" }}>
        {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.ok }} /> : null}
      </View>
    </Pressable>
  );
}

/**
 * New post, laid out like LinkedIn's: close and Post along the top, your photo and name with the audience under it
 * (tap it for Post settings: who can see it and whether you post as yourself or your business), the kind of post,
 * a big writing area, photos and a poll, and a bar of tools above the keyboard.
 * Same rules as the website's post box: up to 10 photos, polls, anonymous questions, offers for Plus members.
 */
export default function Compose() {
  const c = useColors();
  const t = useT();
  const { me } = useAuth();
  const { group } = useLocalSearchParams<{ group?: string }>();
  const [rules, setRules] = useState(DEFAULT_POST_SETTINGS);
  const [bizs, setBizs] = useState<api.BizMini[]>([]);
  const [as, setAs] = useState<string | null>(null);
  const [aud, setAud] = useState<Audience>("members");
  const [kind, setKind] = useState<Kind>("update");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [poll, setPoll] = useState<{ options: string[]; days: number } | null>(null);
  const [anon, setAnon] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [held, setHeld] = useState(false);
  const [done, setDone] = useState(false);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (!me) return;
    api.myBusinesses(me.id).then(setBizs).catch(() => {});
    api.postSettings(me.id).then(setRules).catch(() => {});
  }, [me?.id]);

  const started = Boolean(body.trim() || title.trim() || photos.length || poll);
  // swiping back or the phone's back button with words written: ask first (✕ asks the same way)
  usePreventRemove(started && !busy && !held && !done, () => setAsk(true));
  const close = () => (started && !held && !done ? setAsk(true) : router.back());
  const discard = () => { setAsk(false); setDone(true); setTimeout(() => router.back(), 0); };

  const biz = bizs.find((b) => b.id === as);
  const ready = rules.canPost && (body.trim().length > 0 || photos.length > 0) && !busy;
  const name = anon ? (t.lang === "fr" ? "Membre anonyme" : "Anonymous member") : biz?.name ?? me?.full_name ?? "";
  const audience: Audience = biz ? "public" : aud;
  const audLabel = group ? t("np.inGroup") : t(`np.aud.${audience}` as const);

  const addPhotos = async (camera: boolean) => {
    setError("");
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted && Platform.OS !== "web") return setError(t("story.cameraDenied"));
    }
    const room = POST_LIMITS.photos - photos.length;
    const r = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, allowsMultipleSelection: true, selectionLimit: room });
    if (r.canceled) return;
    setPhotos((x) => [...x, ...r.assets.map((a) => ({ uri: a.uri, mime: a.mimeType ?? "image/jpeg" }))].slice(0, POST_LIMITS.photos));
    setAnon(false);
  };
  const pickKind = (k: Kind) => {
    if (k === "offer" && !rules.offer) return setError(t("np.offerLocked"));
    setError(""); setKind(k);
    if (k !== "question") setAnon(false);
  };
  const toggleAnon = () => { setAnon((x) => !x); setPhotos([]); setPoll(null); setAs(null); };

  const post = async () => {
    if (!me || !ready) return;
    setError(""); setBusy("…");
    try {
      const urls: string[] = [];
      for (const [i, ph] of photos.entries()) {
        setBusy(`${i + 1}/${photos.length}`);
        urls.push(await api.uploadImage(me.id, ph.uri, ph.mime));
      }
      setBusy("…");
      const r = await api.publishPost(me.id, { body, title, kind, audience, asBusiness: as, group: group ?? null, photos: urls, poll, anonymous: anon });
      if ("error" in r) { setError(inLang(r.error, t.lang)); setBusy(""); return; }
      markFeedChanged();
      if (r.held) { setHeld(true); setBusy(""); return; }
      setBusy(""); setDone(true);
      setTimeout(() => router.back(), 0);   // back to where you started; Home shows the new post at the top
    } catch (e) { setError(inLang((e as Error).message, t.lang) || t("common.error")); setBusy(""); }
  };

  if (held) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: c.card, padding: 24, justifyContent: "center", gap: 16 }}>
        <Stack.Screen options={{ headerShown: false }} />
        <Icon name="time-outline" size={40} color={c.ok} />
        <T v="h2">{t("np.held")}</T>
        <Pressable onPress={() => router.back()} style={{ minHeight: 44, borderRadius: 22, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" }} accessibilityRole="button">
          <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: "#FFFFFF" }}>{t("np.done")}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: c.card }}>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        {/* top bar: close, Post */}
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t("np.close")} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="close" size={28} color={c.muted} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable onPress={post} disabled={!ready} accessibilityRole="button" accessibilityLabel={t("np.post")} accessibilityState={{ disabled: !ready, busy: Boolean(busy) }}
            style={{ minHeight: 34, paddingHorizontal: 18, borderRadius: 17, backgroundColor: ready ? c.blue : c.bg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}>
            {busy ? <ActivityIndicator size="small" color={c.muted} /> : null}
            <Text style={{ fontFamily: FONT.semi, fontSize: 15, color: ready ? "#FFFFFF" : c.muted }}>{busy && busy !== "…" ? busy : t("np.post")}</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
          {/* who is posting, and to whom */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {anon ? (
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}><Icon name="eye-off-outline" size={22} color={c.muted} /></View>
            ) : <Avatar uri={biz ? biz.logo_url : me?.avatar_url} name={name} size={48} square={Boolean(biz)} />}
            <View style={{ flex: 1, gap: 3 }}>
              <T v="label" style={{ fontSize: 16 }} lines={1}>{name}</T>
              <Pressable onPress={() => !group && setSheet(true)} disabled={Boolean(group)} accessibilityRole="button" accessibilityLabel={`${t("np.settings")}: ${audLabel}`}
                style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: c.muted, borderRadius: 14, paddingHorizontal: 10, minHeight: 26 }}>
                <Icon name={group ? "people" : AUD[audience]} size={13} color={c.muted} />
                <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: c.muted }}>{audLabel}</Text>
                {!group ? <Icon name="caret-down" size={12} color={c.muted} /> : null}
              </Pressable>
            </View>
          </View>

          {!rules.canPost ? <Banner kind="warn" text={t("np.noPost")} /> : null}

          {/* kind of post */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={t("np.kind")}>
            {KINDS.map((k) => {
              const on = kind === k;
              const tint = k === "update" ? [c.unreadBg, c.blue] : POST_TINT[k];
              const locked = k === "offer" && !rules.offer;
              return (
                <Pressable key={k} onPress={() => pickKind(k)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={{ flexDirection: "row", gap: 4, alignItems: "center", minHeight: 30, paddingHorizontal: 12, borderRadius: 15,
                    backgroundColor: on ? tint[0] : c.card, borderWidth: 1, borderColor: on ? tint[0] : c.line, opacity: locked ? 0.55 : 1 }}>
                  {locked ? <Icon name="lock-closed" size={12} color={c.muted} /> : null}
                  <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 13, color: on ? tint[1] : c.muted }}>{t(`np.k.${k}` as const)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* title and words */}
          {rules.title !== "off" ? (
            <TextInput value={title} onChangeText={(s) => setTitle(s.slice(0, POST_LIMITS.title))} placeholder={t(rules.title === "required" ? "np.titleReq" : "np.title")}
              placeholderTextColor={c.muted} accessibilityLabel={t("np.title")} maxFontSizeMultiplier={1.8}
              style={[{ fontFamily: FONT.head, fontSize: 19, color: c.ink, paddingVertical: 4 }, NO_OUTLINE]} />
          ) : null}
          <TextInput value={body} onChangeText={(s) => setBody(s.slice(0, POST_LIMITS.body))} placeholder={t(kind === "question" ? "np.placeholderQ" : "np.placeholder")}
            placeholderTextColor={c.muted} multiline autoFocus accessibilityLabel={t("np.placeholder")} maxFontSizeMultiplier={2}
            style={[{ minHeight: photos.length || poll ? 130 : 220, fontFamily: FONT.body, fontSize: 17, lineHeight: 25, color: c.ink, textAlignVertical: "top" }, NO_OUTLINE]} />

          {anon ? <Banner text={t("np.anonOn")} /> : null}

          {/* photos */}
          {photos.length ? (
            photos.length === 1 ? (
              <View>
                <Image source={{ uri: photos[0].uri }} style={{ width: "100%", aspectRatio: 1.3, borderRadius: 8, backgroundColor: c.line }} contentFit="cover" accessibilityLabel={t("np.photo")} />
                <Pressable onPress={() => setPhotos([])} accessibilityRole="button" accessibilityLabel={t("np.removePhoto")} hitSlop={8}
                  style={{ position: "absolute", top: 8, end: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="close" size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {photos.map((ph, i) => (
                  <View key={`${ph.uri}-${i}`}>
                    <Image source={{ uri: ph.uri }} style={{ width: 150, height: 150, borderRadius: 8, backgroundColor: c.line }} contentFit="cover" accessibilityLabel={`${t("np.photo")} ${i + 1}`} />
                    <Pressable onPress={() => setPhotos((x) => x.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`${t("np.removePhoto")} ${i + 1}`} hitSlop={8}
                      style={{ position: "absolute", top: 6, end: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="close" size={16} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )
          ) : null}

          {/* poll */}
          {poll ? (
            <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 10, padding: 12, gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <T v="label" style={{ flex: 1, fontSize: 15 }}>{t("np.poll")}</T>
                <Pressable onPress={() => setPoll(null)} accessibilityRole="button" accessibilityLabel={t("np.removePoll")} hitSlop={8}><Icon name="trash-outline" size={19} color={c.muted} /></Pressable>
              </View>
              {poll.options.map((o, i) => (
                <TextInput key={i} value={o} onChangeText={(s) => setPoll({ ...poll, options: poll.options.map((x, j) => (j === i ? s.slice(0, POST_LIMITS.option) : x)) })}
                  placeholder={t("np.option", { n: i + 1 })} placeholderTextColor={c.muted} accessibilityLabel={t("np.option", { n: i + 1 })}
                  style={{ minHeight: 42, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 12, fontFamily: FONT.body, fontSize: 15, color: c.ink, backgroundColor: c.field }} />
              ))}
              {poll.options.length < rules.pollMax ? (
                <Pressable onPress={() => setPoll({ ...poll, options: [...poll.options, ""] })} accessibilityRole="button" style={{ flexDirection: "row", gap: 6, alignItems: "center", minHeight: 32 }}>
                  <Icon name="add" size={18} color={c.blue} /><T v="label" style={{ color: c.blue }}>{t("np.addOption")}</T>
                </Pressable>
              ) : null}
              <T v="small">{t("np.pollFor")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {DAYS.map(([d, key]) => {
                  const on = poll.days === d;
                  return (
                    <Pressable key={d} onPress={() => setPoll({ ...poll, days: d })} accessibilityRole="radio" accessibilityState={{ checked: on }}
                      style={{ minHeight: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: "center", borderWidth: 1, borderColor: on ? c.ok : c.line, backgroundColor: on ? c.ok : c.card }}>
                      <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: on ? "#FFFFFF" : c.muted }}>{t(key, { n: d })}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {error ? <Banner kind="warn" text={error} /> : null}
        </ScrollView>

        {/* tools above the keyboard */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.card }}>
          <Tool icon="image-outline" label={t("np.photo")} onPress={() => addPhotos(false)} disabled={anon || photos.length >= POST_LIMITS.photos} />
          <Tool icon="camera-outline" label={t("np.camera")} onPress={() => addPhotos(true)} disabled={anon || photos.length >= POST_LIMITS.photos} />
          {rules.polls ? <Tool icon="bar-chart-outline" label={t("np.poll")} on={Boolean(poll)} disabled={anon} onPress={() => setPoll(poll ? null : { options: ["", ""], days: 3 })} /> : null}
          {kind === "question" && !group ? <Tool icon="eye-off-outline" label={t("np.anon")} on={anon} onPress={toggleAnon} /> : null}
          <View style={{ flex: 1 }} />
          {body.length > POST_LIMITS.body * 0.8 ? <T v="small" style={{ fontSize: 12 }}>{body.length}/{POST_LIMITS.body}</T> : null}
        </View>

        {/* Post settings: who can see it, and post as yourself or your business */}
        {sheet ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }]}>
            <Pressable style={{ flex: 1 }} onPress={() => setSheet(false)} accessibilityRole="button" accessibilityLabel={t("np.done")} />
            <View style={{ backgroundColor: c.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 16, paddingBottom: 20, paddingTop: 8, gap: 6 }}>
              <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, marginBottom: 6 }} />
              <T v="h2" style={{ fontSize: 18 }}>{t("np.settings")}</T>
              {bizs.length && !anon ? (
                <>
                  <T v="label" style={{ marginTop: 8 }}>{t("np.as")}</T>
                  <Option on={!as} onPress={() => setAs(null)} title={me?.full_name ?? ""} sub={me?.headline} left={<Avatar uri={me?.avatar_url} name={me?.full_name} size={40} />} />
                  {bizs.map((b) => <Option key={b.id} on={as === b.id} onPress={() => setAs(b.id)} title={b.name} sub={t("np.bizPublic")} left={<Avatar uri={b.logo_url} name={b.name} size={40} square />} />)}
                </>
              ) : null}
              <T v="label" style={{ marginTop: 8 }}>{t("np.who")}</T>
              {(["public", "members", "connections"] as Audience[]).map((a) => (
                <Option key={a} on={audience === a} onPress={() => !biz && setAud(a)} title={t(`np.aud.${a}` as const)} sub={t(`np.aud.${a}Sub` as const)}
                  left={<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.bg, alignItems: "center", justifyContent: "center", opacity: biz && a !== "public" ? 0.4 : 1 }}>
                    <Icon name={AUD[a]} size={20} color={c.ink} /></View>} />
              ))}
              <Pressable onPress={() => setSheet(false)} accessibilityRole="button"
                style={{ marginTop: 10, minHeight: 44, borderRadius: 22, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: FONT.semi, fontSize: 16, color: "#FFFFFF" }}>{t("np.done")}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {ask ? <ConfirmSheet title={t("np.discard")} yes={t("np.discardYes")} no={t("np.keep")} onYes={discard} onNo={() => setAsk(false)} /> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
