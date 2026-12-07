import { Image } from "expo-image";

/** Maple's round mark (the SMB Circle icon). */
export function MapleMark({ size = 36 }: { size?: number }) {
  return <Image source={require("../../assets/smb-circle-figure.png")} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityLabel="Maple" />;
}
