/**
 * Maple's avatar. Update 46: a white maple leaf on red, never a human face.
 * Update 83 (feedback round 4): Maple becomes a character, "Your Canadian Small-Business Sidekick": a friendly
 * maple leaf with eyes, a confident smile and small arms, in CanadianSME red, white and navy. It has a few moods
 * that match what Maple is doing (thinking, searching, matching, deadlines, success, handing over to a person).
 * Motion is small and stops by itself, so it never distracts while someone reads; none at all with reduced motion.
 * Character guide: SME-HUB-DESIGN, Update 83 folder.
 */
export const MAPLE_LEAF = "M50 4 57 19 65 14 62 38 76 24 80 33 93 31 88 47 96 52 73 68 76 77 54 74 54 96 46 96 46 74 24 77 27 68 4 52 12 47 7 31 20 33 24 24 38 38 35 14 43 19Z";

export type MapleMood = "idle" | "thinking" | "searching" | "matching" | "deadline" | "success" | "handoff";

const RED = "#C8102E";
const NAVY = "#1E293B";

/** The character itself, in a 100 x 100 box. */
export function MapleBuddySvg({ mood = "idle", size }: { mood?: MapleMood; size: number }) {
  const happy = mood === "success";
  const up = mood === "thinking" ? -2 : 0;
  const wave = mood === "handoff";
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`mlbud ${mood}`} aria-hidden="true" focusable="false">
      <g className="mlbody">
        {/* arms (behind the leaf) */}
        <path d="M22 62 Q12 64 9 72" stroke={NAVY} strokeWidth="4.5" strokeLinecap="round" fill="none" />
        {wave ? (
          <path className="mlwave" d="M78 58 Q88 50 90 40" stroke={NAVY} strokeWidth="4.5" strokeLinecap="round" fill="none" />
        ) : (
          <path d="M78 62 Q88 64 91 72" stroke={NAVY} strokeWidth="4.5" strokeLinecap="round" fill="none" />
        )}
        <path d={MAPLE_LEAF} fill={RED} stroke="#9E0B22" strokeWidth="1.5" strokeLinejoin="round" />
        {/* face */}
        <ellipse cx="34" cy="58" rx="4.5" ry="3" fill="#F7A8B4" opacity=".8" />
        <ellipse cx="66" cy="58" rx="4.5" ry="3" fill="#F7A8B4" opacity=".8" />
        {happy ? (
          <>
            <path d="M36 48 Q41 42 46 48" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            <path d="M54 48 Q59 42 64 48" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <g className="mleyes">
            <ellipse cx="41" cy="47" rx="6.5" ry="7.5" fill="#fff" />
            <ellipse cx="59" cy="47" rx="6.5" ry="7.5" fill="#fff" />
            <circle cx="42" cy={48 + up} r="3.4" fill={NAVY} />
            <circle cx="60" cy={48 + up} r="3.4" fill={NAVY} />
            <circle cx="43.2" cy={46.6 + up} r="1.1" fill="#fff" />
            <circle cx="61.2" cy={46.6 + up} r="1.1" fill="#fff" />
          </g>
        )}
        <path d={happy ? "M40 58 Q50 69 60 58 Z" : "M42 59 Q50 66 58 59"} stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill={happy ? "#fff" : "none"} />
      </g>
      {/* what Maple is doing */}
      {mood === "thinking" && (
        <g className="mldots" fill={NAVY}>
          <circle cx="76" cy="14" r="3" /><circle cx="85" cy="14" r="3" /><circle cx="94" cy="14" r="3" />
        </g>
      )}
      {mood === "searching" && (
        <g stroke={NAVY} strokeWidth="4" fill="#fff">
          <circle cx="86" cy="76" r="8" />
          <path d="M80 82 L72 90" strokeLinecap="round" />
        </g>
      )}
      {mood === "matching" && (
        <g>
          <circle cx="80" cy="14" r="7" fill="#fff" stroke={NAVY} strokeWidth="3" />
          <circle cx="91" cy="20" r="7" fill="#fff" stroke={NAVY} strokeWidth="3" />
          <path d="M77 15 l2.5 2.5 l5 -5" stroke={RED} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {mood === "deadline" && (
        <g>
          <circle cx="85" cy="15" r="10" fill="#fff" stroke={NAVY} strokeWidth="3" />
          <path d="M85 9 V15 L90 18" stroke={NAVY} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </g>
      )}
      {mood === "success" && (
        <g>
          <circle cx="85" cy="15" r="10" fill="#16A34A" />
          <path d="M80 15 l3.5 3.5 l7 -7" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {mood === "handoff" && (
        <g fill="#fff" stroke={NAVY} strokeWidth="3">
          <circle cx="12" cy="14" r="6" />
          <path d="M2 30 Q12 20 22 30" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/**
 * Dec 4 (SK): Maple's identity everywhere on the Hub is the blue-and-red maple leaf badge (public/brand/maple-128.png and maple-256.png).
 * `mood` is kept so callers don't change; a small, quiet motion marks Maple at work.
 */
export function MapleLeaf({ size, big = false, mood = "idle" }: { size: number; big?: boolean; mood?: MapleMood }) {
  return (
    <span className={`mlav mlmark${big ? " big" : ""} m-${mood}`} style={{ width: size, height: size }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={size > 56 ? "/brand/maple-256.png" : "/brand/maple-128.png"} alt="" width={size} height={size} decoding="async" draggable={false} />
    </span>
  );
}

export function MapleTag({ lg = false }: { lg?: boolean }) {
  return <span className={`mltag${lg ? " lg" : ""}`}>AI</span>;
}

/** The line under Maple's name wherever it introduces itself. */
export const MAPLE_TAGLINE = "Your Canadian Small-Business Sidekick";
