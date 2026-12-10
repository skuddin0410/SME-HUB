/** Update 24: the Contact us topics, with the inbox each one goes to (shared by the page and the server). */
export const CTOPICS: [key: string, label: string, inbox: string, icon: string][] = [
  ["account", "Account and sign-in help", "support@smbcircle.com", "key"],
  ["plans", "Membership plans and billing", "support@smbcircle.com", "crown"],
  ["listing", "Business listings and the directory", "support@smbcircle.com", "store"],
  ["partner", "Advertising, sponsorship and partnerships", "info@canadiansme.ca", "trend"],
  ["press", "Media and press", "info@canadiansme.ca", "doc"],
  ["report", "Report a problem or unsafe content", "support@smbcircle.com", "shield"],
];
export const topicLabel = (k: string) => CTOPICS.find((t) => t[0] === k)?.[1] ?? "Something else";
export const topicInbox = (k: string) => CTOPICS.find((t) => t[0] === k)?.[2] ?? "support@smbcircle.com";
