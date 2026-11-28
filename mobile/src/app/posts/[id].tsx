import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { PostCard } from "@/components/PostCard";
import { Avatar, Button, Card, Empty, Field, Icon, LoadFailed, Loading, Row, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { markFeedChanged } from "@/lib/feed-signal";
import { useT } from "@/lib/i18n";
import { blockFlow, reportFlow } from "@/lib/safety";
import { showMenu } from "@/lib/sheet";
import { useColors } from "@/lib/theme";

type C = Awaited<ReturnType<typeof api.comments>>[number];

/** A post with its comments, opened in context (from the feed, a push or a website link). */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const col = useColors();
  const { me } = useAuth();
  const [p, setP] = useState<api.Post | null | undefined>(undefined);
  const [liked, setLiked] = useState(false);
  const [cs, setCs] = useState<C[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    try {
      const x = await api.post(id);      // the row rules decide: a private group post loads only for its members
      setP(x);
      if (x) {
        setCs(await api.comments(id));
        if (me) setLiked((await api.myReactions([id], me.id)).has(id));
      }
    } catch { setFailed(true); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(() => { load(); }, [id, me?.id]);

  if (failed && !p) return <Screen><LoadFailed onRetry={load} pad={false} /></Screen>;
  if (p === undefined) return <Screen><Loading /></Screen>;
  if (p === null) return <Screen><Empty text={t("common.notAvailable")} /></Screen>;
  const send = async () => {
    if (!me) return router.push("/sign-in");
    setBusy(true); setError("");
    try { await api.addComment(id, me.id, text); setText(""); setCs(await api.comments(id)); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: t("post.comments") }} />
      <Screen edges={[]}>
        <PostCard p={p} me={me?.id ?? null} liked={liked} full bleed />
        <T v="h2">{t("post.comments")}</T>
        {cs.map((c) => (
          <Card key={c.id}>
            <Row>
              <Avatar uri={c.author?.avatar_url} name={c.author?.full_name} size={32} />
              <View style={{ flex: 1 }}><T v="label">{c.author?.full_name ?? ""}</T><T v="small">{ago(c.created_at, t.lang)}</T></View>
              {me && c.author && c.author.id !== me.id ? (
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={t("safe.reportComment")} onPress={() => {
                  const who = c.author!;
                  showMenu([
                    { label: t("safe.reportComment"), destructive: true, onPress: () => reportFlow(t, (r) => api.reportMember(me.id, who.id, r, { kind: "comment", body: c.body })) },
                    { label: t("safe.block", { name: who.full_name }), destructive: true,
                      onPress: () => blockFlow(t, me.id, { id: who.id, name: who.full_name }, () => { setCs((x) => x.filter((y) => y.author?.id !== who.id)); markFeedChanged(); }) },
                  ]);
                }}>
                  <Icon name="ellipsis-horizontal" size={18} color={col.muted} />
                </Pressable>
              ) : null}
            </Row>
            <T>{c.body}</T>
          </Card>
        ))}
        {me ? (
          <>
            <Field label={t("post.writeComment")} value={text} onChange={setText} multiline />
            {error ? <T v="small">{error}</T> : null}
            <Button title={t("post.comment")} onPress={send} busy={busy} disabled={!text.trim()} />
          </>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
