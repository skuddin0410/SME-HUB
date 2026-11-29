import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Avatar, Button, Card, Empty, Field, LoadFailed, Loading, Row, Screen, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useColors } from "@/lib/theme";

type Thread = NonNullable<Awaited<ReturnType<typeof api.inquiryThread>>>;

/** An enquiry to a business and its replies (?i=<enquiry>), as on the website's Business messages page. */
export default function InquiryThread() {
  const { i } = useLocalSearchParams<{ i?: string }>();
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [th, setTh] = useState<Thread | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    if (!i) return;
    setFailed(false);
    try { setTh(await api.inquiryThread(i)); } catch { setFailed(true); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(() => { load(); }, [i]);

  if (!i) { router.replace("/messages"); return null; }
  if (failed && !th) return <Screen><LoadFailed onRetry={load} pad={false} /></Screen>;
  if (th === undefined) return <Screen><Loading /></Screen>;
  if (th === null) return <Screen><Empty text={t("common.notAvailable")} /></Screen>;
  const send = async () => {
    if (!me) return;
    setBusy(true);
    try { await api.replyInquiry(th.id, me.id, text); setText(""); await load(); } catch { /* shown as unchanged */ }
    setBusy(false);
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: th.company?.name ?? t("biz.inquiries") }} />
      <Screen edges={[]}>
        <Card onPress={() => th.company && router.push(`/businesses/${th.company.slug}`)} label={th.company?.name}>
          <Row><Avatar uri={th.company?.logo_url} name={th.company?.name} square /><T v="h2">{th.company?.name ?? ""}</T></Row>
        </Card>
        {th.messages.map((m) => {
          const mine = m.author_id === me?.id;
          return (
            <View key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "85%", backgroundColor: mine ? c.blue : c.card,
              borderRadius: 16, padding: 12, borderWidth: mine ? 0 : 1, borderColor: c.line }}>
              <T v="small" style={{ color: mine ? c.onBlue : c.muted }}>
                {m.as_business ? th.company?.name : m.author?.full_name} · {ago(m.created_at, t.lang)}
              </T>
              <T style={{ color: mine ? c.onBlue : c.text }}>{m.body}</T>
            </View>
          );
        })}
        {th.status !== "closed" ? (
          <>
            <Field label={t("msg.write")} value={text} onChange={setText} multiline />
            <Button title={t("common.send")} icon="send" onPress={send} busy={busy} disabled={text.trim().length < 1} />
          </>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
