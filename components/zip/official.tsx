/** CMS Phase 6d (Dec 9, SK): the "Official CanadianSME page" mark, set by the team on pages CanadianSME runs itself. */
export function OfficialMark({ small = false }: { small?: boolean }) {
  return (
    <span title="This page is run by CanadianSME" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#EAF3FB", color: "#04316D", border: "1px solid #b6d6f0", borderRadius: 999, padding: small ? "0 7px" : "2px 9px", fontSize: small ? 11 : 12, fontWeight: 700, lineHeight: small ? "18px" : "18px", whiteSpace: "nowrap", verticalAlign: "middle" }}>
      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: "50%", background: "#0079C4", color: "#fff", fontSize: 9, lineHeight: "14px", textAlign: "center", fontWeight: 700 }}>✓</span>
      Official CanadianSME page
    </span>
  );
}
