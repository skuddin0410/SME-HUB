import { Image } from "expo-image";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode, useCallback, useState } from "react";
import { Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { PostCard } from "@/components/PostCard";
import { Avatar, Empty, Icon, type IconName, LoadFailed, Loading, T } from "@/components/ui";
import * as api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { toWebUrl } from "@/lib/links";
import { markFeedChanged } from "@/lib/feed-signal";
import { blockFlow, reportFlow } from "@/lib/safety";
import { showMenu, showNotice } from "@/lib/sheet";
import { FONT, useColors } from "@/lib/theme";

/** One white band of the profile, like each section of a LinkedIn profile. */
function Section({ title, children, footer }: { title?: string; children: ReactNode; footer?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.card }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: footer ? 6 : 16, gap: 10 }}>
        {title ? <T v="h2" style={{ fontSize: 19 }}>{title}</T> : null}
        {children}
      </View>
      {footer ? (
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>{footer}</View>
      ) : null}
    </View>
  );
}

/** Blue or outlined pill buttons, as on LinkedIn. */
function Btn({ label, icon, kind = "outline", onPress, flex }: { label: string; icon?: IconName; kind?: "solid" | "outline" | "plain"; onPress: () => void; flex?: boolean }) {
  const c = useColors();
  const solid = kind === "solid";
  const fg = solid ? "#FFFFFF" : kind === "plain" ? c.muted : c.blue;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flex: flex ? 1 : undefined, minHeight: 36, borderRadius: 18, paddingHorizontal: 14, flexDirection: "row", gap: 5,
        alignItems: "center", justifyContent: "center", backgroundColor: solid ? c.blue : c.card, borderWidth: 1.2,
        borderColor: solid ? c.blue : kind === "plain" ? c.muted : c.blue, opacity: pressed ? 0.75 : 1 })}>
      {icon ? <Icon name={icon} size={17} color={fg} /> : null}
      {label ? <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 15, color: fg }}>{label}</Text> : null}
    </Pressable>
  );
}

function Chips({ items, tone }: { items: string[]; tone: "help" | "need" }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((x) => (
        <View key={x} style={{ borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: tone === "help" ? c.okBg : c.blush }}>
          <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 13, color: tone === "help" ? c.ok : c.redInk }}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

function ShowAll({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", minHeight: 46, opacity: pressed ? 0.6 : 1 })}>
      <Text maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.semi, fontSize: 15, color: c.muted }}>{label}</Text>
      <Icon name="arrow-forward" size={17} color={c.muted} />
    </Pressable>
  );
}

const SOCIAL: Record<string, [IconName, string]> = {
  linkedin: ["logo-linkedin", "LinkedIn"], instagram: ["logo-instagram", "Instagram"], facebook: ["logo-facebook", "Facebook"],
  x: ["logo-twitter", "X"], twitter: ["logo-twitter", "X"], youtube: ["logo-youtube", "YouTube"], tiktok: ["logo-tiktok", "TikTok"],
};
const site = (w: string) => (/^https?:\/\//i.test(w) ? w : `https://${w}`);

/**
 * A member's profile, laid out like a LinkedIn profile: cover photo and round photo, name, headline, location,
 * connections and followers, Message / Connect / Follow, then About, what they can help with and are looking for,
 * their business, recent posts, experience, details, recommendations and groups.
 * It shows only what the member's privacy settings let this viewer see, exactly like the website.
 */
export default function Member() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const c = useColors();
  const { me } = useAuth();
  const [p, setP] = useState<api.ProfileFull | null | undefined>(undefined);
  const [posts, setPosts] = useState<api.Post[]>([]);
  const [allPosts, setAllPosts] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [link, setLink] = useState<api.ProfileFull["link"]>("none");
  const [following, setFollowing] = useState(false);
  const [contact, setContact] = useState(false);

  // reloads when you come back, so changes saved in Edit profile show at once
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useFocusEffect(useCallback(() => {
    setFailed(false);
    api.profile(id, me?.id ?? null).then((x) => { setP(x); if (x) { setLink(x.link); setFollowing(x.following); } }).catch(() => setFailed(true));
    api.feed(undefined, { authorId: id }).then((x) => setPosts(x.filter((y) => !y.business_id && !y.is_anonymous))).catch(() => {});
  }, [id, me?.id, tries]));

  if (failed && !p) return <View style={{ flex: 1, backgroundColor: c.sep }}><LoadFailed onRetry={() => setTries((n) => n + 1)} /></View>;
  if (p === undefined) return <View style={{ flex: 1, backgroundColor: c.sep }}><Loading /></View>;
  if (p === null) return <View style={{ flex: 1, backgroundColor: c.sep }}><Empty text={t("common.notAvailable")} /></View>;

  const self = link === "self";
  const url = toWebUrl(`/members/${p.id}`, SITE_URL);
  const connect = async () => {
    if (!me) return router.push("/sign-in");
    setLink("pending");
    try {
      const r = await api.connect(me.id, p.id);
      if (r !== "ok") { setLink("none"); showNotice(t(r === "off" ? "net.off" : "net.notAllowed")); }
    } catch { setLink("none"); }
  };
  const follow = async () => {
    if (!me) return router.push("/sign-in");
    const next = !following;
    setFollowing(next);
    try { await api.followMember(me.id, p.id, next); } catch { setFollowing(!next); }
  };
  const more = () => showMenu([
    { label: t("pr.share"), onPress: () => { Share.share({ url, message: `${p.full_name} on SMB Circle: ${url}` }).catch(() => {}); } },
    ...(self ? [{ label: t("pr.editShort"), onPress: () => router.push("/profile/edit") }, { label: t("bc.title"), onPress: () => router.push("/card") }] : []),
    { label: t("common.openWeb"), onPress: () => { WebBrowser.openBrowserAsync(url); } },
    ...(!self && me ? [
      { label: t("safe.reportMember", { name: p.full_name }), destructive: true, onPress: () => reportFlow(t, (r) => api.reportMember(me.id, p.id, r)) },
      { label: t("safe.block", { name: p.full_name }), destructive: true, onPress: () => blockFlow(t, me.id, { id: p.id, name: p.full_name }, () => { markFeedChanged(); router.back(); }) },
    ] : []),
  ], p.full_name);

  const longAbout = p.bio.length > 220;
  const facts: [IconName, string, string][] = [
    ...(p.facts.industry ? [["pricetag-outline", t("pr.industry"), p.facts.industry] as [IconName, string, string]] : []),
    ...(p.facts.founded ? [["flag-outline", t("pr.founded"), p.facts.founded] as [IconName, string, string]] : []),
    ...(p.facts.team ? [["people-outline", t("pr.team"), p.facts.team] as [IconName, string, string]] : []),
    ["calendar-outline", t("pr.since"), new Date(p.created_at).toLocaleDateString(t.lang === "fr" ? "fr-CA" : "en-CA", { month: "long", year: "numeric" })],
  ];
  const shownPosts = allPosts ? posts : posts.slice(0, 2);
  const conn = p.connections == null ? "" : p.connections >= 500 ? t("pr.connections500") : t("pr.connections", { n: p.connections });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.sep }} contentContainerStyle={{ gap: 8, paddingBottom: 32 }}>
      <Stack.Screen options={{ title: p.full_name }} />

      {/* header: cover, photo, name, headline, place, numbers, buttons */}
      <View style={{ backgroundColor: c.card, paddingBottom: 16 }}>
        {p.cover_url ? <Image source={{ uri: p.cover_url }} style={{ width: "100%", aspectRatio: 3.2, backgroundColor: c.blush }} contentFit="cover" accessible={false} />
          : <View style={{ width: "100%", aspectRatio: 3.2, backgroundColor: c.blush }} />}
        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: -52 }}>
            <View style={{ borderRadius: 60, borderWidth: 4, borderColor: c.card, backgroundColor: c.card }}>
              <Avatar uri={p.avatar_url} name={p.full_name} size={104} />
            </View>
            {p.advisor ? (
              <View style={{ flexDirection: "row", gap: 4, alignItems: "center", backgroundColor: c.okBg, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6 }}>
                <Icon name="shield-checkmark" size={14} color={c.ok} />
                <Text style={{ fontFamily: FONT.semi, fontSize: 12, color: c.ok }}>{t("pr.advisor")}</Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            <T v="title" style={{ fontSize: 23 }}>{p.full_name}</T>
            {link === "connected" ? <T v="small" style={{ fontSize: 14 }}>· {t("pr.connected")}</T> : null}
          </View>
          {p.headline ? <T style={{ color: c.ink, fontSize: 15, marginTop: 2 }}>{p.headline}</T> : null}
          {p.businesses[0] ? (
            <Pressable onPress={() => router.push(`/businesses/${p.businesses[0].slug}`)} accessibilityRole="link" style={{ flexDirection: "row", gap: 6, alignItems: "center", marginTop: 6 }}>
              <Avatar uri={p.businesses[0].logo_url} name={p.businesses[0].name} size={20} square />
              <T v="label" style={{ fontSize: 13 }}>{p.businesses[0].name}</T>
            </Pressable>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
            {p.location ? <T v="small">{p.location} · </T> : null}
            <Pressable onPress={() => setContact((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: contact }}>
              <T v="small" style={{ color: c.blue, fontFamily: FONT.semi }}>{t("pr.contact")}</T>
            </Pressable>
          </View>
          {contact ? (
            <View style={{ marginTop: 8, gap: 8, padding: 12, borderRadius: 10, backgroundColor: c.bg }}>
              {p.website ? <Pressable onPress={() => Linking.openURL(site(p.website))} accessibilityRole="link" style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Icon name="globe-outline" size={18} color={c.muted} /><T v="label" style={{ color: c.blue }}>{p.website.replace(/^https?:\/\//, "")}</T></Pressable> : null}
              {p.facts.email ? <Pressable onPress={() => Linking.openURL(`mailto:${p.facts.email}`)} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Icon name="mail-outline" size={18} color={c.muted} /><T v="label" style={{ color: c.blue }}>{p.facts.email}</T></Pressable> : null}
              {p.facts.phone ? <Pressable onPress={() => Linking.openURL(`tel:${p.facts.phone!.replace(/[^0-9+]/g, "")}`)} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Icon name="call-outline" size={18} color={c.muted} /><T v="label" style={{ color: c.blue }}>{p.facts.phone}</T></Pressable> : null}
              {Object.entries(p.social).filter(([k, v]) => SOCIAL[k] && v).map(([k, v]) => (
                <Pressable key={k} onPress={() => Linking.openURL(v)} accessibilityRole="link" style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <Icon name={SOCIAL[k][0]} size={18} color={c.muted} /><T v="label" style={{ color: c.blue }}>{SOCIAL[k][1]}</T>
                </Pressable>
              ))}
              <Pressable onPress={() => Share.share({ url, message: url }).catch(() => {})} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Icon name="person-circle-outline" size={18} color={c.muted} /><T v="small">{url.replace(/^https:\/\//, "")}</T>
              </Pressable>
            </View>
          ) : null}
          <T v="small" style={{ color: c.blue, fontFamily: FONT.semi, marginTop: 6 }}>
            {[p.followers != null ? t("pr.followers", { n: p.followers.toLocaleString() }) : "", conn].filter(Boolean).join(" · ")}
          </T>
          {p.mutual ? <T v="small" style={{ marginTop: 2 }}>{t("pr.mutual", { n: p.mutual })}</T> : null}
          {p.founding_number ? (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center", marginTop: 8 }}>
              <Icon name="ribbon" size={16} color={c.red} /><T v="label" style={{ fontSize: 13, color: c.redInk }}>{t("pr.founding", { n: p.founding_number })}</T>
            </View>
          ) : null}

          {/* actions */}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
            {self ? (
              <>
                <Btn flex kind="solid" icon="create-outline" label={t("pr.editShort")} onPress={() => router.push("/profile/edit")} />
                <Btn flex icon="qr-code-outline" label={t("bc.mine")} onPress={() => router.push("/card")} />
              </>
            ) : link === "connected" ? (
              <>
                <Btn flex kind="solid" icon="paper-plane" label={t("pr.message")} onPress={() => router.push(`/messages/${p.id}`)} />
                <Btn flex icon={following ? "checkmark" : "add"} label={following ? t("pr.unfollow") : t("pr.follow")} onPress={follow} />
              </>
            ) : (
              <>
                <Btn flex kind={link === "pending" ? "plain" : "solid"} icon={link === "pending" ? "time-outline" : "person-add"}
                  label={link === "pending" ? t("post.pending") : t("post.connect")} onPress={() => link === "none" && connect()} />
                <Btn flex icon="paper-plane-outline" label={t("pr.message")} onPress={() => router.push(`/messages/${p.id}`)} />
              </>
            )}
            <Pressable onPress={more} accessibilityRole="button" accessibilityLabel={t("pr.share")}
              style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1.2, borderColor: c.muted, alignItems: "center", justifyContent: "center" }}>
              <Icon name="ellipsis-horizontal" size={18} color={c.muted} />
            </Pressable>
          </View>
          {p.advisor && !self ? (
            <View style={{ marginTop: 8 }}>
              <Btn kind="outline" icon="calendar-outline" label={t("pr.book")} onPress={() => WebBrowser.openBrowserAsync(url)} />
            </View>
          ) : null}
        </View>
      </View>

      {/* About */}
      {p.bio ? (
        <Section title={t("pr.about")}>
          <Pressable onPress={() => setAboutOpen(true)} disabled={!longAbout || aboutOpen}>
            <T lines={aboutOpen || !longAbout ? undefined : 4} style={{ color: c.ink, fontSize: 14, lineHeight: 21 }}>{p.bio}</T>
            {longAbout && !aboutOpen ? <T v="small" style={{ textAlign: "right", fontFamily: FONT.semi }}>{t("post.seeMore")}</T> : null}
          </Pressable>
        </Section>
      ) : null}

      {/* the Hub's own matchmaking: what they help with and what they need */}
      {p.helps.length || p.needs.length ? (
        <Section>
          {p.helps.length ? <><T v="label" style={{ fontSize: 15 }}>{t("pr.helps")}</T><Chips items={p.helps} tone="help" /></> : null}
          {p.needs.length ? <><T v="label" style={{ fontSize: 15, marginTop: p.helps.length ? 6 : 0 }}>{t("pr.needs")}</T><Chips items={p.needs} tone="need" /></> : null}
        </Section>
      ) : null}

      {/* Activity */}
      <Section title={t("pr.activity")}
        footer={posts.length > 2 && !allPosts ? <ShowAll label={t("pr.allPosts", { n: posts.length })} onPress={() => setAllPosts(true)} /> : undefined}>
        {p.followers != null ? <T v="small" style={{ color: c.blue, fontFamily: FONT.semi, marginTop: -6 }}>{t("pr.followers", { n: p.followers.toLocaleString() })}</T> : null}
        {!posts.length ? <T v="small">{t("pr.noPosts")}</T> : null}
      </Section>
      {shownPosts.length ? (
        <View style={{ gap: 8, marginTop: -8 }}>
          {shownPosts.map((x) => <PostCard key={x.id} p={x} me={me?.id ?? null} liked={false} relation={self ? "self" : link === "connected" ? "connected" : undefined} />)}
        </View>
      ) : null}

      {/* Experience */}
      {p.history.length || p.businesses.length ? (
        <Section title={t("pr.experience")}>
          {p.history.map((h, i) => {
            const b = p.businesses.find((x) => h.org && x.name === h.org);
            return (
              <Pressable key={i} onPress={() => b && router.push(`/businesses/${b.slug}`)} disabled={!b}
                style={{ flexDirection: "row", gap: 12, paddingBottom: 12, borderBottomWidth: i < p.history.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: c.line }}>
                {b ? <Avatar uri={b.logo_url} name={b.name} size={44} square />
                  : <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}><Icon name="briefcase-outline" size={22} color={c.muted} /></View>}
                <View style={{ flex: 1 }}>
                  <T v="label" style={{ fontSize: 15 }}>{h.role}</T>
                  {h.org ? <T style={{ fontSize: 14, color: c.ink }}>{h.org}</T> : null}
                  {h.years ? <T v="small">{h.years}</T> : null}
                </View>
              </Pressable>
            );
          })}
        </Section>
      ) : null}

      {/* Details */}
      <Section title={t("pr.details")}>
        {facts.map(([icon, label, value]) => (
          <View key={label} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <Icon name={icon} size={20} color={c.muted} />
            <View style={{ flex: 1 }}><T v="small">{label}</T><T v="label" style={{ fontSize: 14 }}>{value}</T></View>
          </View>
        ))}
      </Section>

      {/* Recommendations */}
      {p.recs.length ? (
        <Section title={t("pr.recs")}>
          {p.recs.map((r, i) => (
            <View key={r.id} style={{ gap: 8, paddingBottom: 12, borderBottomWidth: i < p.recs.length - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: c.line }}>
              <Pressable onPress={() => r.author && router.push(`/members/${r.author.id}`)} style={{ flexDirection: "row", gap: 10, alignItems: "center" }} accessibilityRole="link">
                <Avatar uri={r.author?.avatar_url} name={r.author?.full_name} size={40} />
                <View style={{ flex: 1 }}>
                  <T v="label" style={{ fontSize: 14 }}>{r.author?.full_name ?? ""}</T>
                  <T v="small" lines={1}>{r.author?.headline ?? ""}</T>
                  <T v="small" lines={1} style={{ fontSize: 11 }}>{r.relationship}</T>
                </View>
              </Pressable>
              <T style={{ fontSize: 14, color: c.ink }}>{r.body}</T>
            </View>
          ))}
        </Section>
      ) : null}

      {/* Groups */}
      {p.groups.length ? (
        <Section title={t("pr.groups")}>
          {p.groups.map((g) => (
            <Pressable key={g.slug} onPress={() => router.push(`/groups/${g.slug}`)} accessibilityRole="link" style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: c.blush, alignItems: "center", justifyContent: "center" }}><Icon name="people" size={22} color={c.redInk} /></View>
              <View style={{ flex: 1 }}><T v="label" style={{ fontSize: 14 }}>{g.name}</T><T v="small">{t("pr.members", { n: g.members.toLocaleString() })}</T></View>
            </Pressable>
          ))}
        </Section>
      ) : null}

    </ScrollView>
  );
}
