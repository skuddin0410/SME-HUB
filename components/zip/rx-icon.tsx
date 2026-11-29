import type { ReactionKind } from "@/lib/reactions";

/**
 * The hub's own reaction icons: a coloured round badge with a white symbol, drawn the same on every device
 * (phone emoji look different on Windows, Mac and Android). Works in server and client components (no hooks).
 */
const RX: Record<ReactionKind, { from: string; to: string; fill?: boolean; d: string }> = {
  // Update 65 (review item 3): Valuable (a gem), Insightful, Interested, I can help, Collaborate, Celebrate
  like: { from: "#4F8BFF", to: "#1D5FE0", d: '<path d="M6 3h12l4 6-10 12L2 9Z"/><path d="M2 9h20"/><path d="m10 3-2 6 4 12 4-12-2-6"/>' },
  insight: { from: "#FFC24D", to: "#E08A00", d: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>' },
  interested: { from: "#2DD4BF", to: "#0E7490", d: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>' },
  support: { from: "#34C38F", to: "#0E8A5F", d: '<path d="M11 14h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16"/><path d="m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 15 6 6"/><path d="M19.5 8.5c.7-.7 1.5-1.6 1.5-2.7A2.73 2.73 0 0 0 16 4a2.78 2.78 0 0 0-5 1.8c0 1.2.8 2 1.5 2.8L16 12Z"/>' },
  collaborate: { from: "#FB923C", to: "#C2410C", d: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>' },
  celebrate: { from: "#F87171", to: "#B91C1C", d: '<path d="M5.8 11.3 2 22l10.7-3.8"/><path d="M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z"/><path d="M14 10l.9-1.6c.3-.6.9-.9 1.5-.9h.5c.9 0 1.5-.8 1.4-1.6a2.9 2.9 0 0 1 2-3.1L22 2"/><path d="M11 2l.3.8c.3.9-.2 1.8-1.1 2-.7.1-1.2.7-1.2 1.4V7"/><path d="M17 15h.6c.7 0 1.3-.5 1.4-1.2.2-.9 1.1-1.5 2-1.1l1 .3"/>' },
};

export function RxIcon({ kind, size = 20, ring = true }: { kind: ReactionKind; size?: number; ring?: boolean }) {
  const r = RX[kind];
  const g = Math.round(size * 0.56);
  return (
    <span
      aria-hidden="true"
      className="rxi"
      style={{
        width: size, height: size, borderRadius: "50%", display: "inline-grid", placeItems: "center", flex: "none", color: "#fff",
        background: `linear-gradient(160deg, ${r.from}, ${r.to})`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,.35), inset 0 -1px 0 rgba(0,0,0,.12)${ring ? ", 0 0 0 1.5px var(--surface, #fff)" : ""}`,
      }}
    >
      <svg viewBox="0 0 24 24" width={g} height={g} fill={r.fill ? "#fff" : "none"} stroke="#fff" strokeWidth={r.fill ? 1.2 : 2.1} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: r.d }} />
    </span>
  );
}

/** The reaction's symbol alone, in the current text colour (no badge): used on the React button once you have reacted. */
export function RxGlyph({ kind, size = 17 }: { kind: ReactionKind; size?: number }) {
  const r = RX[kind];
  return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill={r.fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={r.fill ? 1.2 : 1.9} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: r.d }} />;
}
