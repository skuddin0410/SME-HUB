"use client";

import { useRecovery } from "@/components/error-recovery";

/**
 * The last safety net, for an error in the site's outer frame (where app/error.tsx can't reach).
 * Without it, Next.js shows its raw "Application error: a client-side exception has occurred" page.
 * Same quiet recovery as app/error.tsx; styles are inline because the site's stylesheet may not have loaded.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const recovering = useRecovery(error, reset, "root");
  const font = "Inter, 'Segoe UI', Helvetica, Arial, sans-serif";
  return (
    <html lang="en-CA">
      <body style={{ margin: 0, background: "#F4F3F0", color: "#18181B", fontFamily: font }}>
        <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
          {recovering ? (
            <p role="status" style={{ fontSize: 14, color: "#71717A" }}>Loading…</p>
          ) : (
            <>
              <h1 style={{ fontSize: 24, fontWeight: 600, margin: 0 }}>That did not work</h1>
              <p style={{ fontSize: 14, color: "#52525B", marginTop: 8, maxWidth: 360 }}>Nothing was saved. Try again; if it keeps happening, reload the page.</p>
              <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
                <button type="button" onClick={() => window.location.reload()} style={{ background: "#0079C4", color: "#fff", border: 0, borderRadius: 12, padding: "8px 20px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                  Try again
                </button>
                <a href="/feed" style={{ border: "1px solid #0079C4", color: "#0079C4", borderRadius: 12, padding: "8px 20px", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
                  Go to the feed
                </a>
              </div>
              {error.digest && <p style={{ fontSize: 12, color: "#71717A", marginTop: 16 }}>Reference: {error.digest}</p>}
            </>
          )}
        </main>
      </body>
    </html>
  );
}
