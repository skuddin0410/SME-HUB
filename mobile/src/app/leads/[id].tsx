import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Avatar, Banner, Empty, Icon, type IconName, Loading, SOFT, T } from "@/components/ui";
import * as api from "@/lib/api";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { inLang } from "@/lib/messages-fr";
import { showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";
import { STATUS_TINT } from "@/lib/lead-status";

const STATUSES: api.LeadStatus[] = ["new", "quoted", "won", "lost"];

/**
 * One lead: who it is and what they need; Reply (in the business enquiry if it came from the business page, otherwise
 * in Messages; either one clears "waiting for your reply"); status; a private note; the contact details they shared;
 * and "Remind me tomorrow". Nothing is ever sent in the owner's name automatically.
 */
export default function LeadDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const c = useColors();
  const [l, setL] = useState<api.Lead | null | undefined>(undefined);
  const [note, setNote] = useState("");
  const [why, setWhy] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState(false);
  const load = () => api.leads().then((all) => {
    const x = all.find((y) => y.id === id) ?? null;
    setL(x); setError(false);
    if (x) { setNote(x.note ?? ""); setWhy(x.lost_reason ?? ""); setEmail(x.contact_email ?? ""); setPhone(x.contact_phone ?? ""); }
  }).catch(() => { setError(true); setL((v) => v ?? null); });
  useEffect(() => { load(); }, [id]);

  if (l === undefined) return <View style={{ flex: 1, backgroundColor: c.sep }}><Loading /></View>;
  if (!l) return <View style={{ flex: 1, backgroundColor: c.sep, padding: 16 }}>{error ? <Banner kind="warn" text={t("common.error")} action={{ label: t("common.retry"), onPress: load }} /> : <Empty text={t("common.notAvailable")} />}</View>;

  const save = async (patch: Parameters<typeof api.updateLead>[1], ok = t("ld.saved")) => {
    const before = l;
    setL({ ...l, ...patch } as api.Lead);
    const bad = await api.updateLead(l.id, patch).catch(() => t("common.error"));
    if (bad) { setL(before); showNotice(inLang(bad, t.lang)); } else showNotice(ok);
  };
  const reply = () => (l.inquiry_id ? router.push({ pathname: "/businesses/messages", params: { i: l.inquiry_id } }) : l.contact ? router.push(`/messages/${l.contact.id}`) : null);
  const field = (label: string, value: string, set: (s: string) => void, kb?: "email-address" | "phone-pad", multiline?: boolean) => (
    <View style={{ gap: 4 }}>
      <T v="small" style={{ fontSize: 12 }}>{label}</T>
      <TextInput value={value} onChangeText={set} keyboardType={kb} autoCapitalize={kb ? "none" : "sentences"} multiline={multiline} accessibilityLabel={label} placeholderTextColor={c.muted}
        style={[{ minHeight: multiline ? 90 : 44, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c.bubble, color: c.ink, fontFamily: FONT.body, fontSize: 15, textAlignVertical: multiline ? "top" : "center" },
          Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
    </View>
  );
  const card = (children: React.ReactNode) => <View style={[{ backgroundColor: c.card, borderRadius: 20, padding: 16, gap: 12 }, SOFT]}>{children}</View>;
  const btn = (icon: IconName, label: string, onPress: () => void, solid = false) => (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1.2, borderColor: c.blue, backgroundColor: solid ? c.blue : c.card, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}>
      <Icon name={icon} size={17} color={solid ? "#FFFFFF" : c.blue} /><Text style={{ fontFamily: FONT.semi, fontSize: 15, color: solid ? "#FFFFFF" : c.blue }}>{label}</Text>
    </Pressable>
  );
  const when = l.follow_up_at ? new Date(l.follow_up_at).toLocaleString(t.lang === "fr" ? "fr-CA" : "en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.sep }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: l.contact?.full_name ?? t("ld.title") }} />
      {card(<>
        <Pressable onPress={() => l.contact && router.push(`/members/${l.contact.id}`)} accessibilityRole="link" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar uri={l.contact?.avatar_url} name={l.contact?.full_name ?? ""} size={56} />
          <View style={{ flex: 1 }}>
            <T v="h2" style={{ fontSize: 18 }}>{l.contact?.full_name ?? "SMB Circle member"}</T>
            <T v="small">{[t(`ld.s.${l.source}` as const), l.contact?.location].filter(Boolean).join(" · ")}</T>
            {l.company ? <T v="small">{t("ld.for", { name: l.company.name })}</T> : null}
          </View>
        </Pressable>
        {l.need ? <T style={{ color: c.ink, fontSize: 15 }}>{l.need}</T> : null}
        {l.status === "new" && !l.replied_at ? <Banner kind="warn" text={t("ld.waiting")} /> : null}
        <View style={{ flexDirection: "row", gap: 10 }}>
          {btn("chatbubble-ellipses-outline", t("ld.reply"), reply, true)}
          {l.contact_phone ? btn("call-outline", t("ld.call"), () => Linking.openURL(`tel:${l.contact_phone!.replace(/[^0-9+]/g, "")}`)) : null}
          {l.contact_email ? btn("mail-outline", t("ld.email"), () => Linking.openURL(`mailto:${l.contact_email}`)) : null}
        </View>
      </>)}

      {card(<>
        <T v="label" style={{ fontSize: 15 }}>{t("ld.status")}</T>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {STATUSES.map((s) => {
            const on = l.status === s;
            const [bg, fg] = STATUS_TINT[s];
            return (
              <Pressable key={s} onPress={() => !on && save({ status: s, lost_reason: s === "lost" ? why : null })} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={{ minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: "center", backgroundColor: on ? bg : c.card, borderWidth: 1.2, borderColor: on ? fg : c.line }}>
                <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: on ? fg : c.muted }}>{t(`ld.${s}` as const)}</Text>
              </Pressable>
            );
          })}
        </View>
        {l.status === "lost" ? <>{field(t("ld.why"), why, setWhy)}{why !== (l.lost_reason ?? "") ? btn("checkmark", t("ld.save"), () => save({ status: "lost", lost_reason: why })) : null}</> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="alarm-outline" size={17} color={c.muted} />
          <T v="small" style={{ flex: 1 }}>{when ? t("ld.next", { when }) : ""}</T>
          <Pressable onPress={() => save({ follow_up_at: api.tomorrowNineEastern() }, t("ld.reminded"))} accessibilityRole="button" hitSlop={6}>
            <T v="label" style={{ color: c.blue }}>{t("ld.remind")}</T>
          </Pressable>
        </View>
      </>)}

      {card(<>
        {field(t("ld.note"), note, setNote, undefined, true)}
        <T v="small" style={{ fontSize: 12, marginTop: -6 }}>{t("ld.noteHint")}</T>
        {note !== (l.note ?? "") ? btn("checkmark", t("ld.save"), () => save({ note })) : null}
      </>)}

      {card(<>
        <T v="label" style={{ fontSize: 15 }}>{t("ld.contact")}</T>
        {field(t("ld.email"), email, setEmail, "email-address")}
        {field(t("ld.call"), phone, setPhone, "phone-pad")}
        {email !== (l.contact_email ?? "") || phone !== (l.contact_phone ?? "") ? btn("checkmark", t("ld.save"), () => save({ contact_email: email, contact_phone: phone })) : null}
      </>)}

      {l.events.length ? card(<>
        <T v="label" style={{ fontSize: 15 }}>{t("ld.history")}</T>
        {l.events.map((e, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.line, marginTop: 6 }} />
            <View style={{ flex: 1 }}><T style={{ color: c.ink }}>{e.body}</T><T v="small" style={{ fontSize: 12 }}>{ago(e.created_at, t.lang)}</T></View>
          </View>
        ))}
      </>) : null}
    </ScrollView>
  );
}
