/** Dates and sizes in Canadian style (Brand guidelines, section 8): November 27, 2026 · 9:30 a.m. ET. */
const ZONE: Record<string, string> = {
  PT: "America/Vancouver", MT: "America/Edmonton", CT: "America/Winnipeg", ET: "America/Toronto", AT: "America/Halifax",
};

export function eventTimes(startsAt: string | null, tz: string, lang: "en" | "fr", phoneZone?: string) {
  if (!startsAt) return null;
  const d = new Date(startsAt);
  const loc = lang === "fr" ? "fr-CA" : "en-CA";
  const fmt = (zone: string) => new Intl.DateTimeFormat(loc, { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(d).replace("a.m.", "a.m.").replace("p.m.", "p.m.");
  const eventZone = ZONE[tz] ?? ZONE.ET;
  const date = new Intl.DateTimeFormat(loc, { timeZone: eventZone, weekday: "short", month: "long", day: "numeric", year: "numeric" }).format(d);
  const here = phoneZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sameZone = new Intl.DateTimeFormat("en", { timeZone: here, hour: "numeric", minute: "numeric" }).format(d)
    === new Intl.DateTimeFormat("en", { timeZone: eventZone, hour: "numeric", minute: "numeric" }).format(d);
  return { date, time: `${fmt(eventZone)} ${tz}`, local: sameZone ? null : fmt(here) };
}

export function ago(iso: string, lang: "en" | "fr", now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  const fr = lang === "fr";
  if (s < 60) return fr ? "à l’instant" : "now";
  const m = Math.round(s / 60); if (m < 60) return fr ? `${m} min` : `${m}m`;
  const h = Math.round(m / 60); if (h < 24) return fr ? `${h} h` : `${h}h`;
  const d = Math.round(h / 24); if (d < 7) return fr ? `${d} j` : `${d}d`;
  return new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric" }).format(new Date(iso));
}

export function bytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}
