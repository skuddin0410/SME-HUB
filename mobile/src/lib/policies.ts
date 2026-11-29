import * as WebBrowser from "expo-web-browser";
import { SITE_URL } from "./config";

/** The website's public policy pages (Update 45). The app links to them rather than copying the wording. */
export const POLICY = {
  terms: "/policies/terms", privacy: "/policies/privacy-policy", membership: "/policies/membership-terms", guidelines: "/policies/community-guidelines",
} as const;
export type PolicyKey = keyof typeof POLICY;
export const policyUrl = (k: PolicyKey) => `${SITE_URL}${POLICY[k]}`;
export const openPolicy = (k: PolicyKey) => WebBrowser.openBrowserAsync(policyUrl(k));
