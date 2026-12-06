/**
 * The app's building blocks, in the SMB Circle style: white cards on cream, thin borders, 16 px card corners,
 * 12 px button corners, one blue main button. Text scales with the phone's text size; every control is labelled
 * for screen readers; spacing uses start/end so right-to-left languages lay out correctly.
 */
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import type { ComponentProps, ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useT } from "@/lib/i18n";
import { useIsOnline } from "@/lib/online";
import { FONT, RADIUS, SIZE, useColors } from "@/lib/theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];
export const Icon = ({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) => {
  const c = useColors();
  return <Ionicons name={name} size={size} color={color ?? c.ink} accessibilityElementsHidden importantForAccessibility="no" />;
};

type TVariant = "title" | "h2" | "body" | "small" | "label" | "muted";
export function T({ v = "body", style, children, lines, role }: { v?: TVariant; style?: StyleProp<TextStyle>; children: ReactNode; lines?: number; role?: "header" | "text" }) {
  const c = useColors();
  const base: Record<TVariant, TextStyle> = {
    title: { fontFamily: FONT.head, fontSize: SIZE.title, color: c.ink, lineHeight: SIZE.title * 1.2 },
    h2: { fontFamily: FONT.head, fontSize: SIZE.h2, color: c.ink, lineHeight: SIZE.h2 * 1.25 },
    body: { fontFamily: FONT.body, fontSize: SIZE.body, color: c.text, lineHeight: SIZE.body * 1.45 },
    small: { fontFamily: FONT.body, fontSize: SIZE.small, color: c.muted, lineHeight: SIZE.small * 1.4 },
    label: { fontFamily: FONT.semi, fontSize: SIZE.small, color: c.ink },
    muted: { fontFamily: FONT.body, fontSize: SIZE.small, color: c.muted },
  };
  return (
    <Text numberOfLines={lines} maxFontSizeMultiplier={2.2} accessibilityRole={role ?? (v === "title" || v === "h2" ? "header" : "text")}
      style={[base[v], { writingDirection: "auto", textAlign: "auto" } as TextStyle, style]}>{children}</Text>
  );
}

/** A full screen: safe area, cream background, optional scroll. */
export function Screen({ children, scroll = true, style, edges = ["top"] }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle>; edges?: ("top" | "bottom")[] }) {
  const c = useColors();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? <ScrollView contentContainerStyle={[{ padding: 16, gap: 12, paddingBottom: 40 }, style]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        : <View style={[{ flex: 1 }, style]}>{children}</View>}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const c = useColors();
  const s: ViewStyle = { backgroundColor: c.card, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: RADIUS.card, padding: 16, gap: 8 };
  if (!onPress) return <View style={[s, style]}>{children}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s, style, pressed && { opacity: 0.85 }]}>{children}</Pressable>;
}

export function Button({ title, onPress, kind = "primary", icon, busy, disabled, small, label }:
  { title: string; onPress: () => void; kind?: "primary" | "secondary" | "danger" | "ghost"; icon?: IconName; busy?: boolean; disabled?: boolean; small?: boolean; label?: string }) {
  const c = useColors();
  const bg = { primary: c.blue, secondary: c.card, danger: c.card, ghost: "transparent" }[kind];
  const fg = { primary: c.onBlue, secondary: c.ink, danger: c.red, ghost: c.blue }[kind];
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      style={({ pressed }) => [{
        minHeight: small ? 36 : 44, paddingHorizontal: small ? 14 : 18, borderRadius: RADIUS.button, backgroundColor: bg,
        borderWidth: kind === "secondary" || kind === "danger" ? 1 : 0, borderColor: c.line, flexDirection: "row", gap: 8,
        alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      }]}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text maxFontSizeMultiplier={1.8} style={{ fontFamily: FONT.semi, fontSize: small ? 13 : 15, color: fg }}>{title}</Text>
    </Pressable>
  );
}

export function Avatar({ uri, name, size = 40, square }: { uri?: string | null; name?: string; size?: number; square?: boolean }) {
  const c = useColors();
  const initials = (name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "·";
  const r = square ? 8 : size / 2;
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: r, backgroundColor: c.line }} accessibilityIgnoresInvertColors accessible={false} />;
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: r, backgroundColor: c.blush, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: FONT.semi, color: c.redInk, fontSize: size * 0.38 }} allowFontScaling={false}>{initials}</Text>
    </View>
  );
}

export function Pill({ text, bg, fg }: { text: string; bg?: string; fg?: string }) {
  const c = useColors();
  return <View style={{ alignSelf: "flex-start", backgroundColor: bg ?? c.blush, borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
    <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 12, color: fg ?? c.redInk }}>{text}</Text></View>;
}

export function Row({ children, style, gap = 10 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>{children}</View>;
}

export function Field({ value, onChange, placeholder, label, secure, multiline, keyboard, autoComplete, onSubmit }:
  { value: string; onChange: (s: string) => void; placeholder?: string; label: string; secure?: boolean; multiline?: boolean;
    keyboard?: ComponentProps<typeof TextInput>["keyboardType"]; autoComplete?: ComponentProps<typeof TextInput>["autoComplete"]; onSubmit?: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.muted} secureTextEntry={secure}
        multiline={multiline} keyboardType={keyboard} autoComplete={autoComplete} autoCapitalize={secure || keyboard === "email-address" ? "none" : "sentences"}
        accessibilityLabel={label} onSubmitEditing={onSubmit} maxFontSizeMultiplier={2}
        style={{ minHeight: multiline ? 96 : 44, borderWidth: 1, borderColor: c.line, borderRadius: RADIUS.button, paddingHorizontal: 12, paddingVertical: 10,
          backgroundColor: c.field, color: c.ink, fontFamily: FONT.body, fontSize: SIZE.body, textAlignVertical: multiline ? "top" : "center", textAlign: "auto" } as TextStyle} />
    </View>
  );
}

/** A row of choices (tabs inside a screen, audience pickers). */
export function Segments<K extends string>({ value, options, onChange, label }: { value: K; options: [K, string][]; onChange: (k: K) => void; label: string }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel={label} contentContainerStyle={{ gap: 8 }}>
      {options.map(([k, text]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: "center", borderRadius: RADIUS.pill, borderWidth: 1,
              borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.card }}>
            <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 13, color: on ? c.bg : c.ink }}>{text}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A short message strip. `action` adds a button on the right (for example "Try again"). */
export function Banner({ text, kind = "info", action }: { text: string; kind?: "info" | "ok" | "warn"; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  const [bg, fg] = kind === "ok" ? [c.okBg, c.ok] : kind === "warn" ? [c.warnBg, c.warn] : [c.card, c.text];
  return <View accessibilityRole="alert" style={{ backgroundColor: bg, borderRadius: RADIUS.button, padding: 12, borderWidth: kind === "info" ? 1 : 0, borderColor: c.line,
    flexDirection: "row", alignItems: "center", gap: 10 }}>
    <Text maxFontSizeMultiplier={2} style={{ flex: 1, fontFamily: FONT.body, fontSize: SIZE.small, color: fg }}>{text}</Text>
    {action ? (
      <Pressable onPress={action.onPress} accessibilityRole="button" hitSlop={8}
        style={{ minHeight: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: fg, justifyContent: "center" }}>
        <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: FONT.semi, fontSize: 13, color: fg }}>{action.label}</Text>
      </Pressable>
    ) : null}
  </View>;
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return <View style={{ alignItems: "center", padding: 24, gap: 12 }}><T v="small" style={{ textAlign: "center" }}>{text}</T>{action}</View>;
}

export function Loading() {
  const c = useColors();
  return <View style={{ padding: 32, alignItems: "center" }}><ActivityIndicator color={c.muted} accessibilityLabel="Loading" /></View>;
}

export function ListItem({ title, sub, icon, onPress, right, avatar }: { title: string; sub?: string; icon?: IconName; onPress?: () => void; right?: ReactNode; avatar?: ReactNode }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={sub ? `${title}, ${sub}` : title}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8, opacity: pressed ? 0.7 : 1 }]}>
      {avatar ?? (icon ? <Icon name={icon} size={22} color={c.ink} /> : null)}
      <View style={{ flex: 1 }}><T v="label" lines={2}>{title}</T>{sub ? <T v="small" lines={2}>{sub}</T> : null}</View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={c.muted} /> : null)}
    </Pressable>
  );
}

/** Pill tabs in a grey track (Commi kit): the selected one fills blue, with an optional red count. */
export function SegmentedControl<K extends string>({ value, options, onChange, label }:
  { value: K; options: [K, string, number?][]; onChange: (k: K) => void; label: string }) {
  const c = useColors();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row", backgroundColor: c.track, borderRadius: 26, padding: 4, gap: 4 }}>
      {options.map(([k, text, n]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={n ? `${text}, ${n}` : text}
            style={{ flex: 1, minHeight: 42, borderRadius: 22, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.blue : "transparent" }}>
            <Text maxFontSizeMultiplier={1.5} numberOfLines={1} style={{ fontFamily: FONT.semi, fontSize: 14, color: on ? "#FFFFFF" : c.muted }}>{text}</Text>
            {n ? <View style={{ minWidth: 18, height: 18, borderRadius: 9, backgroundColor: on ? "#FFFFFF" : c.red, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 }}>
              <Text allowFontScaling={false} style={{ fontFamily: FONT.semi, fontSize: 11, color: on ? c.blue : "#FFFFFF" }}>{n}</Text></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** The soft shadow the community-app style uses under cards. */
export const SOFT: ViewStyle = { shadowColor: "#1B2440", shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 3 }, elevation: 2 };

/**
 * When a screen couldn't load: "You're offline" if the phone has no connection, otherwise "Something went wrong",
 * both with Try again. Used instead of an empty screen, so a dropped connection never looks like missing content.
 */
export function LoadFailed({ onRetry, pad = true }: { onRetry: () => void; pad?: boolean }) {
  const t = useT();
  const online = useIsOnline();
  return (
    <View style={{ padding: pad ? 16 : 0 }}>
      <Banner kind={online ? "warn" : "info"} text={online ? t("common.error") : t("common.offlineShort")} action={{ label: t("common.retry"), onPress: onRetry }} />
    </View>
  );
}
