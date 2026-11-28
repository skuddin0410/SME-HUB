import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { TopBar } from "@/components/TopBar";
import { Avatar, Banner, Icon, type IconName, Loading, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

/** A white band with a heading, like each section of LinkedIn's My Network page. */
function Section({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.card, paddingVertical: 12 }}>
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, marginBottom: 10 }}>
          <T v="label" style={{ flex: 1, fontSize: 15 }} role="header">{title}</T>{action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** The outlined pill buttons LinkedIn uses for Connect and Follow. */
function Pill({ label, onPress, done, icon }: { label: string; onPress: () => void; done?: boolean; icon?: IconName }) {
  const c = useColors();
  const fg = done ? c.muted : c.blue;
  return (
    <Pressable onPress={onPress} disabled={done} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center", minHeight: 32, borderRadius: 16,
        borderWidth: 1, borderColor: fg, paddingHorizontal: 12, alignSelf: "stretch", opacity: pressed ? 0.7 : 1 })}>
      {icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 14, color: fg }}>{label}</Text>
    </Pressable>
  );
}

/** A card in the two-column grid: cover photo, round photo (or square logo), name, one line about them, a button. */
function Tile({ cover, photo, square, name, sub, extra, button, onOpen, onDismiss }:
  { cover?: string | null; photo: string | null; square?: boolean; name: string; sub?: string; extra?: string; button: React.ReactNode; onOpen: () => void; onDismiss?: () => void }) {
  const c = useColors();
  return (
    <View style={{ width: "48.5%", borderRadius: 8, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: c.line, backgroundColor: c.card, overflow: "hidden" }}>
      <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={sub ? `${name}, ${sub}` : name} style={{ alignItems: "center", flex: 1 }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: "100%", height: 56 }} contentFit="cover" accessible={false} />
          : <View style={{ width: "100%", height: 56, backgroundColor: c.blush }} />}
        <View style={{ marginTop: -36, borderRadius: square ? 10 : 40, borderWidth: 3, borderColor: c.card, backgroundColor: c.card }}>
          <Avatar uri={photo} name={name} size={72} square={square} />
        </View>
        <View style={{ paddingHorizontal: 10, paddingTop: 6, alignItems: "center", minHeight: 74 }}>
          <T v="label" lines={2} style={{ textAlign: "center", fontSize: 14 }}>{name}</T>
          {sub ? <T v="small" lines={2} style={{ textAlign: "center", fontSize: 12, marginTop: 2 }}>{sub}</T> : null}
          {extra ? <T v="small" lines={1} style={{ textAlign: "center", fontSize: 11, marginTop: 4 }}>{extra}</T> : null}
        </View>
      </Pressable>
      <View style={{ padding: 10, paddingTop: 6 }}>{button}</View>
      {onDismiss ? (
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={`Hide ${name}`} hitSlop={8}
          style={{ position: "absolute", top: 6, end: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" size={15} color="#FFFFFF" />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * My Network, laid out like LinkedIn's: manage your network, invitations to accept, then people you may know and
 * businesses to follow in two-column cards. The same connections and follows as the website.
 */
export default function Network() {
  const c = useColors();
  const t = useT();
  const { me } = useAuth();
  const [n, setN] = useState<api.Network | null>(null);
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [followed, setFollowed] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!me) return;
    try { setN(await api.network(me.id)); setError(false); } catch { setError(true); }
  }, [me?.id]);
  useFocusEffect(useCallback(() => { if (!n) load(); }, [load, n]));

  const connect = async (id: string) => {
    if (!me) return;
    setAsked((s) => new Set(s).add(id));
    try {
      const r = await api.connect(me.id, id);
      if (r !== "ok") { setAsked((s) => { const x = new Set(s); x.delete(id); return x; }); showNotice(t(r === "off" ? "net.off" : "net.notAllowed")); }
    } catch { setAsked((s) => { const x = new Set(s); x.delete(id); return x; }); }
  };
  const answer = async (p: api.NetPerson, yes: boolean) => {
    if (!me || !n) return;
    setN({ ...n, invites: n.invites.filter((x) => x.id !== p.id), connections: n.connections + (yes ? 1 : 0) });
    try { if (yes) await api.acceptInvite(me.id, p.id); else await api.ignoreInvite(me.id, p.id); } catch { load(); }
  };
  const follow = async (id: string) => {
    if (!me) return;
    setFollowed((s) => new Set(s).add(id));
    try { await api.follow(id, me.id, true); } catch { setFollowed((s) => { const x = new Set(s); x.delete(id); return x; }); }
  };

  const manage: [IconName, string, number | null, () => void][] = n ? [
    ["people-outline", t("net.connections"), n.connections, () => router.push("/connections")],
    ["business-outline", t("net.following"), n.following, () => router.push({ pathname: "/connections", params: { tab: "following" } })],
    ["chatbubbles-outline", t("net.groups"), n.groups, () => router.push({ pathname: "/search", params: { kind: "groups" } })],
    ["calendar-outline", t("net.events"), null, () => router.push("/events")],
  ] : [];
  const people = (n?.people ?? []).filter((p) => !hidden.has(p.id));

  return (
    <View style={{ flex: 1, backgroundColor: c.sep }}>
      <TopBar />
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {error ? <View style={{ padding: 12 }}><Banner kind="warn" text={t("common.error")} /></View> : null}
        {!n && !error ? <Loading /> : null}
        {n ? (
          <>
            <Section title={t("net.manage")}>
              {manage.map(([icon, label, count, go]) => (
                <Pressable key={label} onPress={go} accessibilityRole="button" accessibilityLabel={count != null ? `${label}, ${count}` : label}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
                  <Icon name={icon} size={22} color={c.muted} />
                  <T v="label" style={{ flex: 1, color: c.text }}>{label}</T>
                  {count != null ? <T v="small">{count}</T> : null}
                  <Icon name="chevron-forward" size={16} color={c.muted} />
                </Pressable>
              ))}
            </Section>

            {n.invites.length ? (
              <Section title={t("net.invites", { n: n.invites.length })}>
                {n.invites.map((p, i) => (
                  <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10,
                    borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line }}>
                    <Pressable onPress={() => router.push(`/members/${p.id}`)} accessibilityRole="link" accessibilityLabel={p.full_name} style={{ flexDirection: "row", gap: 12, flex: 1, alignItems: "center" }}>
                      <Avatar uri={p.avatar_url} name={p.full_name} size={56} />
                      <View style={{ flex: 1 }}>
                        <T v="label" lines={1} style={{ fontSize: 14 }}>{p.full_name}</T>
                        <T v="small" lines={2} style={{ fontSize: 12 }}>{p.headline ?? ""}</T>
                      </View>
                    </Pressable>
                    <Pressable onPress={() => answer(p, false)} accessibilityRole="button" accessibilityLabel={`${t("net.ignore")} ${p.full_name}`}
                      style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: c.muted, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="close" size={20} color={c.muted} />
                    </Pressable>
                    <Pressable onPress={() => answer(p, true)} accessibilityRole="button" accessibilityLabel={`${t("net.accept")} ${p.full_name}`}
                      style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: c.blue, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="checkmark" size={20} color={c.blue} />
                    </Pressable>
                  </View>
                ))}
              </Section>
            ) : null}

            {people.length ? (
              <Section title={n.city ? t("net.peopleNear", { city: n.city }) : t("net.people")}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8, paddingHorizontal: 12 }}>
                  {people.map((p) => (
                    <Tile key={p.id} cover={p.cover_url} photo={p.avatar_url} name={p.full_name} sub={p.headline} extra={p.location}
                      onOpen={() => router.push(`/members/${p.id}`)} onDismiss={() => setHidden((s) => new Set(s).add(p.id))}
                      button={<Pill label={asked.has(p.id) || n.sent.includes(p.id) ? t("post.pending") : t("post.connect")} icon={asked.has(p.id) ? "time-outline" : "person-add"}
                        done={asked.has(p.id) || n.sent.includes(p.id)} onPress={() => connect(p.id)} />} />
                  ))}
                </View>
              </Section>
            ) : null}

            {n.businesses.length ? (
              <Section title={t("net.biz")}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8, paddingHorizontal: 12 }}>
                  {n.businesses.map((b) => (
                    <Tile key={b.id} cover={b.cover_url} photo={b.logo_url} square name={b.name} sub={[b.category, b.city].filter(Boolean).join(" · ")}
                      extra={t("net.followers", { n: b.followers + (followed.has(b.id) ? 1 : 0) })} onOpen={() => router.push(`/businesses/${b.slug}`)}
                      button={<Pill label={followed.has(b.id) ? t("post.following") : t("post.follow")} icon={followed.has(b.id) ? "checkmark" : "add"}
                        done={followed.has(b.id)} onPress={() => follow(b.id)} />} />
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
