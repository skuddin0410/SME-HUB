import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Banner, Button, Field, Screen, Segments, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";

type Media = { uri: string; kind: "image" | "video"; mime: string; seconds?: number };

function Preview({ m }: { m: Media }) {
  const player = useVideoPlayer(m.kind === "video" ? m.uri : null, (p) => { p.loop = true; p.muted = true; p.play(); });
  return m.kind === "video"
    ? <VideoView player={player} style={{ width: "100%", aspectRatio: 9 / 16, borderRadius: 16, backgroundColor: "#000" }} contentFit="cover" nativeControls={false} />
    : <Image source={{ uri: m.uri }} style={{ width: "100%", aspectRatio: 9 / 16, borderRadius: 16 }} contentFit="cover" accessibilityLabel="Story preview" />;
}

/**
 * Community Stories from the phone: take or choose a photo or short video, preview it, choose who sees it, share.
 * The website's rules apply unchanged (who may post, audiences, video length, team review, expiry).
 */
export default function NewStory() {
  const t = useT();
  const { me } = useAuth();
  const [media, setMedia] = useState<Media | null>(null);
  const [caption, setCaption] = useState("");
  const [aud, setAud] = useState<"members" | "conn" | "public">("members");
  const [as, setAs] = useState("me");
  const [bizs, setBizs] = useState<api.BizMini[]>([]);
  const [rules, setRules] = useState({ hours: 24, maxVideo: 60, perStory: 5 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);

  useEffect(() => {
    api.storySettings().then(setRules).catch(() => {});
    if (me) api.myBusinesses(me.id).then(setBizs).catch(() => {});
  }, [me?.id]);

  const take = async (camera: boolean) => {
    setMsg(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images", "videos"], quality: 0.85, videoMaxDuration: rules.maxVideo, allowsEditing: false };
    if (camera) {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return setMsg({ kind: "warn", text: t("story.cameraDenied") });
    }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (r.canceled) return;
    const a = r.assets[0];
    const kind = a.type === "video" ? "video" : "image";
    const seconds = a.duration ? a.duration / 1000 : undefined;
    if (kind === "video" && seconds && seconds > rules.maxVideo + 0.5) {
      return setMsg({ kind: "warn", text: t.lang === "fr" ? `Les vidéos peuvent durer ${rules.maxVideo} secondes.` : `Videos can be up to ${rules.maxVideo} seconds.` });
    }
    setMedia({ uri: a.uri, kind, mime: a.mimeType ?? (kind === "video" ? "video/mp4" : "image/jpeg"), seconds });
  };
  const publish = async () => {
    if (!me || !media) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api.publishStory(me.id, caption, aud, as === "me" ? null : as, [media]);
      setMsg({ kind: "ok", text: r.pending ? t("story.review") : t("story.live") });
      setTimeout(() => router.back(), 1200);
    } catch (e) {
      // the database's own message, such as "videos can be up to 30 seconds", is shown as written
      setMsg({ kind: "warn", text: String((e as Error).message ?? "").replace(/^stories(\.[a-zA-Z]+)?: /, "") || t("common.error") });
    }
    setBusy(false);
  };

  return (
    <Screen edges={[]}>
      {!media ? (
        <View style={{ gap: 12 }}>
          <Button icon="camera-outline" title={t("story.camera")} onPress={() => take(true)} />
          <Button kind="secondary" icon="images-outline" title={t("story.library")} onPress={() => take(false)} />
          <T v="small">{t("story.expires", { h: rules.hours })}</T>
        </View>
      ) : (
        <>
          <Preview m={media} />
          <Field label={t("story.caption")} value={caption} onChange={(s) => setCaption(s.slice(0, 220))} />
          <T v="label">{t("compose.audience")}</T>
          <Segments label={t("compose.audience")} value={aud} onChange={setAud} options={[["members", t("aud.members")], ["conn", t("aud.conn")], ["public", t("aud.public")]]} />
          {bizs.length ? (
            <>
              <T v="label">{t("story.as")}</T>
              <Segments label={t("story.as")} value={as} onChange={setAs} options={[["me", t("story.me")], ...bizs.map((b) => [b.id, b.name] as [string, string])]} />
            </>
          ) : null}
          <T v="small">{t("story.expires", { h: rules.hours })}</T>
          {msg ? <Banner kind={msg.kind} text={msg.text} /> : null}
          <Button title={t("story.publish")} onPress={publish} busy={busy} />
          <Button kind="ghost" title={t("common.cancel")} onPress={() => setMedia(null)} />
        </>
      )}
      {!media && msg ? <Banner kind={msg.kind} text={msg.text} /> : null}
    </Screen>
  );
}
