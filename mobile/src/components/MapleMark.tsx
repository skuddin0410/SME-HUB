import { Image } from "expo-image";

/** Maple's round mark (the SME Hub icon). */
export function MapleMark({ size = 36 }: { size?: number }) {
  return <Image source={require("../../assets/sme-hub-icon.png")} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityLabel="Maple" />;
}
