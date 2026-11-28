import { Image } from "expo-image";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { PostCard } from "@/components/PostCard";
import { Avatar, Banner, Button, Card, Empty, Field, Loading, Row, Screen, Segments, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { useColors } from "@/lib/theme";

type Biz = NonNullable<Awaited<ReturnType<typeof api.business>>>;

/**
 * A business profile. Built for the show floor: one tap to follow, one to message the team, while standing at the booth.
 * The message is the same enquiry the website sends: it lands in the business inbox and the owner's My leads.
 */
export default function Business() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [b, setB] = useState<Biz | null | undefined>(undefined);
  const [following, setFollowing] = useState(false);
  const [posts, setPosts] = useState<api.Post[]>([]);
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState<"message" | "quote">("message");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const x = await api.business(slug);
        setB(x);
        if (x && me) setFollowing(await api.isFollowing(x.id, me.id));
        if (x) setPosts(await api.feed(undefined, { businessId: x.id }).catch(() => []));
      } catch { setB(null); }
    })();
  }, [slug, me?.id]);

  if (b === undefined) return <Screen><Loading /></Screen>;
  if (b === null) return <Screen><Empty text={t("common.notAvailable")} /></Screen>;

  const toggleFollow = async () => {
    if (!me) return router.push("/sign-in");
    const next = !following;
    setFollowing(next); setB({ ...b, followers: b.followers + (next ? 1 : -1) });
    try { await api.follow(b.id, me.id, next); } catch { setFollowing(!next); setB({ ...b }); setNote({ kind: "warn", text: t("common.error") }); }
  };
  const send = async () => {
    if (!me || text.trim().length < 2) return;
    setBusy(true); setNote(null);
    try {
      await api.sendInquiry(b.id, me.id, text, kind);
      setText(""); setWriting(false); setNote({ kind: "ok", text: t("biz.sent") });
    } catch (e) {
      setNote({ kind: "warn", text: (e as Error).message || t("common.error") });
    }
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: b.name }} />
      <Screen edges={[]}>
        {b.cover_url ? <Image source={{ uri: b.cover_url }} style={{ height: 120, borderRadius: 16, backgroundColor: c.line }} contentFit="cover" accessible={false} /> : null}
        <Row>
          <Avatar uri={b.logo_url} name={b.name} square size={64} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="title">{b.name}</T>
            <T v="small">{[b.category, [b.city, b.province].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</T>
            <T v="small">{t("biz.followers", { n: b.followers })}{b.reviews ? ` · ★ ${Number(b.rating ?? 0).toFixed(1)} (${b.reviews})` : ""}</T>
          </View>
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Button kind={following ? "secondary" : "primary"} icon={following ? "checkmark" : "add"} title={following ? t("biz.following") : t("biz.follow")} onPress={toggleFollow}
              label={following ? `${t("biz.following")} ${b.name}` : `${t("biz.follow")} ${b.name}`} />
          </View>
          <View style={{ flex: 1 }}>
            <Button kind="secondary" icon="chatbubble-ellipses-outline" title={t("biz.message")} onPress={() => (me ? setWriting(true) : router.push("/sign-in"))} />
          </View>
        </Row>
        {note ? <Banner kind={note.kind} text={note.text} /> : null}
        {writing ? (
          <Card>
            <T v="h2">{t("biz.inquiryTitle", { name: b.name })}</T>
            <T v="small">{t("biz.inquiryHint")}</T>
            <Segments label={t("biz.message")} value={kind} onChange={setKind} options={[["message", t("biz.message")], ["quote", t("biz.quote")]]} />
            <Field label={t("msg.write")} value={text} onChange={setText} multiline />
            <Row>
              <View style={{ flex: 1 }}><Button kind="secondary" title={t("common.cancel")} onPress={() => setWriting(false)} /></View>
              <View style={{ flex: 1 }}><Button title={t("common.send")} icon="send" onPress={send} busy={busy} disabled={text.trim().length < 2} /></View>
            </Row>
          </Card>
        ) : null}
        {b.description ? <Card><T v="h2">{t("biz.about")}</T><T>{b.description}</T></Card> : null}
        {b.services.length ? (
          <Card>
            <T v="h2">{t("biz.services")}</T>
            {b.services.map((s) => (
              <View key={s.id} style={{ gap: 2, paddingVertical: 6 }}>
                <T v="label">{s.name}{s.price != null ? ` · ${s.price_type === "from" ? "from " : ""}$${s.price}` : ""}</T>
                {s.description ? <T v="small">{s.description}</T> : null}
              </View>
            ))}
          </Card>
        ) : null}
        {posts.map((p) => <PostCard key={p.id} p={p} me={me?.id ?? null} liked={false} bleed />)}
      </Screen>
    </KeyboardAvoidingView>
  );
}
