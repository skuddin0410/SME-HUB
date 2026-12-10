import type { Metadata } from "next";
import { INDEXABLE, SHARE_CARD, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "./globals.css";
import { THEME_SCRIPT } from "@/lib/theme";
import { BOOT_GUARD } from "@/lib/boot-guard";
import { VersionWatch } from "@/components/version-watch";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL || "http://localhost:3000"),
  title: { default: `${SITE_NAME}: Canada's small business network`, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: { siteName: SITE_NAME, type: "website", locale: "en_CA", images: [SHARE_CARD] },
  twitter: { card: "summary_large_image", images: [SHARE_CARD.url] },
  // closed to search engines until the real domain is set (see lib/seo.ts)
  robots: INDEXABLE ? { index: true, follow: true } : { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-CA" suppressHydrationWarning>
      <head>
        {/* first: if the page's files fail while a new version is deploying, retry quietly (lib/boot-guard.ts) */}
        <script dangerouslySetInnerHTML={{ __html: BOOT_GUARD }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="antialiased">
        {children}
        <VersionWatch />
      </body>
    </html>
  );
}
