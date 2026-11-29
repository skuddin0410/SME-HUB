import AsyncStorage from "@react-native-async-storage/async-storage";

/** Whether this member agreed, on this phone, to Maple sending questions to the AI service (asked once, can be withdrawn). */
const key = (me: string) => `maple-consent:${me}`;
export const hasMapleConsent = async (me: string) => (await AsyncStorage.getItem(key(me))) === "1";
export const giveMapleConsent = (me: string) => AsyncStorage.setItem(key(me), "1");
export const withdrawMapleConsent = (me: string) => AsyncStorage.removeItem(key(me));
