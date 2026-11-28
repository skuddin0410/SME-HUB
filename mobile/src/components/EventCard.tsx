import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, SOFT, T } from "./ui";
import * as api from "@/lib/api";
import { eventTimes } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { FONT, RADIUS, useColors } from "@/lib/theme";

/** Live from the start time until the end (or 2 hours after the start when there's no end time). */
export function isLive(e: api.HubEvent, now: number) {
  if (!e.starts_at) return false;
  const start = new Date(e.starts_at).getTime();
  const end = e.ends_at ? new Date(e.ends_at).getTime() : start + 2 * 3600_000;
  return start <= now && now < end;
}

/**
 * An event in the community-app style SK chose: the event's picture with a "Live now" badge, a date tile
 * (red month, big day), the title, who hosts it and when.
 */
export function EventCard({ e, now, width }: { e: api.HubEvent; now: number; width?: number }) {
  const c = useColors();
  const t = useT();
  const w = eventTimes(e.starts_at, e.tz, t.lang);
  const d = e.starts_at ? new Date(e.starts_at) : null;
  const loc = t.lang === "fr" ? "fr-CA" : "en-CA";
  const live = isLive(e, now);
  const img = api.coverUrl(e.img);
  return (
    <Pressable onPress={() => router.push(`/events/${e.slug}`)} accessibilityRole="link"
      accessibilityLabel={[live ? t("ev.live") : "", e.title, w ? `${w.date}, ${w.time}` : e.when_label].filter(Boolean).join(", ")}
      style={({ pressed }) => [{ width, backgroundColor: c.card, borderRadius: RADIUS.card, overflow: "hidden", opacity: pressed ? 0.9 : 1 }, SOFT]}>
      <View>
        {img ? <Image source={{ uri: img }} style={{ width: "100%", aspectRatio: 2 }} contentFit="cover" accessible={false} />
          : <View style={{ width: "100%", aspectRatio: 2, backgroundColor: c.blueSoft, padding: 16, justifyContent: "flex-end" }}>
              <Text numberOfLines={2} style={{ fontFamily: FONT.head, fontSize: 22, color: c.ink }}>{e.title}</Text></View>}
        {live ? (
          <View style={{ position: "absolute", top: 12, start: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFFFF", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.red }} />
            <Text style={{ fontFamily: FONT.semi, fontSize: 13, color: "#18181B" }}>{t("ev.live")}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 12, padding: 14 }}>
        <View style={{ width: 48, height: 52, borderRadius: 10, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center" }}>
          {d ? (
            <>
              <Text style={{ fontFamily: FONT.semi, fontSize: 11, color: c.red }}>{d.toLocaleDateString(loc, { month: "short" }).toUpperCase().replace(".", "")}</Text>
              <Text style={{ fontFamily: FONT.head, fontSize: 19, color: c.ink }}>{d.getDate()}</Text>
            </>
          ) : <Icon name="calendar-outline" size={20} color={c.muted} />}
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T v="label" style={{ fontSize: 16, lineHeight: 21 }} lines={2}>{e.title}</T>
          {e.host?.full_name ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="person-outline" size={14} color={c.muted} />
              <T v="small" lines={1}>{t("ev.host", { name: e.host.full_name })}</T>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="calendar-clear-outline" size={14} color={c.muted} />
            <T v="small" lines={1}>{w ? `${w.date.replace(/^[^,]+, /, "")} @ ${w.time}` : e.when_label || t("ev.tba")}</T>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name={e.fmt === "online" ? "videocam-outline" : "location-outline"} size={14} color={c.muted} />
            <T v="small" lines={1}>{[e.fmt === "online" ? t("ev.online") : [e.city, e.prov].filter(Boolean).join(", "), !e.price ? t("ev.free") : `$${e.price}`].filter(Boolean).join(" · ")}</T>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/**
 * The Commi kit's big event card: the event's photo filling the card, darkened so the large white title reads,
 * the place, the date, a "Live now" badge, and a blue "Join now" button. Used on Home → Events.
 */
export function EventPoster({ e, now }: { e: api.HubEvent; now: number }) {
  const c = useColors();
  const t = useT();
  const live = isLive(e, now);
  const img = api.coverUrl(e.img);
  const w = eventTimes(e.starts_at, e.tz, t.lang);
  const where = e.fmt === "online" ? t("ev.online") : [e.venue, e.city, e.prov].filter(Boolean).join(", ");
  return (
    <Pressable onPress={() => router.push(`/events/${e.slug}`)} accessibilityRole="link" accessibilityLabel={[live ? t("ev.live") : "", e.title, where].filter(Boolean).join(", ")}
      style={({ pressed }) => ({ height: 210, borderRadius: 28, overflow: "hidden", backgroundColor: "#17181A", opacity: pressed ? 0.92 : 1 })}>
      {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,12,18,0.55)" }]} />
      <View style={{ flex: 1, padding: 20, justifyContent: "space-between" }}>
        <View style={{ gap: 6 }}>
          {live ? (
            <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFFFF", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.red }} />
              <Text style={{ fontFamily: FONT.semi, fontSize: 12, color: "#18181B" }}>{t("ev.live")}</Text>
            </View>
          ) : null}
          <Text numberOfLines={2} maxFontSizeMultiplier={1.4} style={{ fontFamily: FONT.head, fontSize: 24, lineHeight: 30, color: "#FFFFFF" }}>{e.title}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name={e.fmt === "online" ? "videocam" : "location"} size={14} color="#FFFFFF" />
            <Text numberOfLines={1} style={{ fontFamily: FONT.body, fontSize: 13, color: "rgba(255,255,255,0.9)" }}>{where}</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ minHeight: 36, paddingHorizontal: 18, borderRadius: 18, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: FONT.semi, fontSize: 14, color: "#FFFFFF" }}>{t("hm.join")}</Text>
          </View>
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT.semi, fontSize: 13, color: "rgba(255,255,255,0.9)" }}>
            {w ? `${w.date.replace(/^[^,]+, /, "").replace(/, \d{4}$/, "")} · ${w.time}` : e.when_label || t("ev.tba")}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
