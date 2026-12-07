import { Contact } from "expo-contacts";
import { Linking, Platform } from "react-native";
import { contactUrl, type CardData } from "./card";
import { SITE_URL } from "./config";

/**
 * "Save contact": on a phone, opens the phone's own New contact form already filled in with only what the card shows
 * (the member can check it, then tap Save). It reads nothing from the address book. In a browser, or if the form
 * can't open, the website's contact file downloads instead (the same file the website card page offers).
 */
export async function saveContact(d: CardData) {
  if (Platform.OS !== "web") {
    try {
      const [givenName, ...rest] = d.name.trim().split(/\s+/);
      const [city, province] = (d.city ?? "").split(",").map((s) => s.trim());
      await Contact.presentCreateForm({
        givenName, familyName: rest.join(" ") || undefined, company: d.business, jobTitle: d.title,
        phones: d.phone ? [{ label: "work", number: d.phone }] : undefined,
        emails: d.email ? [{ label: "work", address: d.email }] : undefined,
        urlAddresses: d.website ? [{ label: "work", url: /^https?:\/\//.test(d.website) ? d.website : `https://${d.website}` }] : undefined,
        addresses: city ? [{ label: "work", city, region: province, country: "Canada" }] : undefined,
        note: `Saved from SMB Circle · ${contactUrl(d.handle, SITE_URL).replace(/\/contact\.vcf$/, "")}`,
      });
      return;
    } catch { /* fall back to the contact file */ }
  }
  await Linking.openURL(contactUrl(d.handle, SITE_URL));
}
