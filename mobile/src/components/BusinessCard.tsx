import { Image } from "expo-image";
import { useMemo } from "react";
import { Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { Icon } from "./ui";
import { SITE_URL } from "@/lib/config";
import { CARD_STYLES, bizLine, cardLink, cardUrl, initials, qrPath, qrModules, type CardData } from "@/lib/card";
import { FONT } from "@/lib/theme";

/** A QR code drawn as one shape. It always stays dark on light so phones can read it in every card style. */
export function QR({ value, size, colour = "#0F172A", bg = "#FFFFFF" }: { value: string; size: number; colour?: string; bg?: string }) {
  const q = useMemo(() => qrPath(qrModules(value), 2), [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${q.size} ${q.size}`} accessibilityLabel="QR code">
      <Rect width={q.size} height={q.size} fill={bg} />
      <Path d={q.d} fill={colour} />
    </Svg>
  );
}

const logoLight = require("../../assets/bc-logo.png");
const logoDark = require("../../assets/bc-logo-dark.png");

/**
 * The business card, the same layout as the website's card (Update 31) and its download: the SMB Circle logo and
 * MEMBER, photo, name, title, business and city, the details the member switched on, then the QR code and link.
 * `scale` 1 is the website's 300 x 420; the "Show to scan" screen draws it bigger.
 */
export function BusinessCard({ d, scale = 1, qr = true }: { d: CardData; scale?: number; qr?: boolean }) {
  const t = CARD_STYLES[d.style];
  const s = (n: number) => n * scale;
  const line = bizLine(d);
  const det: [React.ComponentProps<typeof Icon>["name"], string][] = [];
  if (d.phone) det.push(["call-outline", d.phone]);
  if (d.email) det.push(["mail-outline", d.email]);
  if (d.website) det.push(["globe-outline", d.website.replace(/^https?:\/\//, "")]);
  const fs = Math.max(16, Math.min(24, Math.floor(268 / Math.max(1, d.name.length * 0.55))));
  return (
    <View accessibilityRole="image" accessibilityLabel={`Business card for ${d.name}, ${[d.title, line].filter(Boolean).join(", ")}, ${t.n} style`}
      style={{ width: s(300), height: s(420), borderRadius: s(10), overflow: "hidden", alignItems: "center", paddingHorizontal: s(16), paddingTop: s(16), paddingBottom: s(14),
        backgroundColor: t.bg, shadowColor: "#0F172A", shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 8 }}>
      {t.g ? (
        <Svg style={{ position: "absolute", top: 0, left: 0 }} width={s(300)} height={s(420)}>
          <Defs><LinearGradient id="g" x1="0" y1="0" x2="0.55" y2="1"><Stop offset="0" stopColor={t.bg} /><Stop offset="1" stopColor={t.g} /></LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#g)" />
        </Svg>
      ) : null}
      {t.stripe ? <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: s(5), backgroundColor: t.acc }} /> : null}
      <View style={{ width: "100%", height: s(18), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Image source={t.dark ? logoDark : logoLight} style={{ width: s(70), height: s(18) }} contentFit="contain" accessible={false} />
        <Text style={{ fontFamily: FONT.semi, fontSize: s(10), letterSpacing: s(1.4), color: t.acc }}>MEMBER</Text>
      </View>
      <View style={{ marginTop: s(14), borderRadius: s(40), borderWidth: s(3), borderColor: t.ring, overflow: "hidden" }}>
        {d.avatar ? <Image source={{ uri: d.avatar }} style={{ width: s(62), height: s(62) }} contentFit="cover" accessible={false} />
          : <View style={{ width: s(62), height: s(62), backgroundColor: t.acc === "#111111" ? "#111111" : "#B3241A", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: FONT.head, fontSize: s(22), color: "#FFFFFF" }}>{initials(d.name)}</Text></View>}
      </View>
      <Text numberOfLines={2} style={{ fontFamily: FONT.head, fontSize: s(fs), lineHeight: s(fs * 1.2), color: t.ink, marginTop: s(9), textAlign: "center" }}>{d.name}</Text>
      {d.title ? <Text numberOfLines={1} style={{ fontFamily: FONT.body, fontSize: s(13), color: t.sub, textAlign: "center" }}>{d.title}</Text> : null}
      {line ? <Text numberOfLines={2} style={{ fontFamily: FONT.semi, fontSize: s(13), lineHeight: s(17), color: t.ink, marginTop: s(2), textAlign: "center" }}>{line}</Text> : null}
      {det.length ? (
        <View style={{ alignItems: "center", marginTop: s(4), gap: s(1) }}>
          {det.map(([icon, v]) => (
            <View key={icon} style={{ flexDirection: "row", alignItems: "center", gap: s(4) }}>
              <Icon name={icon} size={s(12)} color={t.sub} />
              <Text numberOfLines={1} style={{ fontFamily: FONT.body, fontSize: s(12), color: t.sub }}>{v}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {qr ? (
        <>
          <View style={{ marginTop: "auto", padding: s(7), borderRadius: s(8), backgroundColor: t.qrbg }}>
            <QR value={cardUrl(d.handle, SITE_URL, "qr")} size={s(90)} bg={t.qrbg} />
          </View>
          <Text style={{ fontFamily: FONT.body, fontSize: s(10.5), color: t.sub, marginTop: s(6) }}>{cardLink(d.handle, SITE_URL)}</Text>
        </>
      ) : null}
    </View>
  );
}
