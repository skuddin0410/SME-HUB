/** Search words, the same way the website builds them (lib/hub.ts ftsQuery, lib/categories.ts catTerms). */
export const CATSYN: Record<string, string> = {"lawyer":"legal law","lawyers":"legal law","attorney":"legal law","accountant":"accounting","accountants":"accounting","cpa":"accounting","bookkeeper":"bookkeeping","mechanic":"auto repair","dentist":"dentists","doctor":"medical clinics","realtor":"real estate agents","caterer":"catering","developer":"software development","designer":"design","trucker":"trucking","mover":"moving","movers":"moving","cleaner":"cleaning","electrician":"electricians","plumber":"plumbers","roofer":"roofing","painter":"painting","baker":"bakeries","barber":"barbers","vet":"veterinarians","photographer":"photographers","tutor":"tutoring","coach":"coaching","recruiter":"recruiters","web":"web design"};
export function ftsQuery(q: string) {
  return (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8).map((w) => `${w}:*`).join(" & ");
}
export function catTerms(q: string) {
  const ws = q.toLowerCase().split(/\s+/).map((w) => CATSYN[w] ?? w).join(" ").split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, "")).filter((w) => w.length > 2);
  return ws.map((w) => w.slice(0, Math.max(3, Math.min(5, w.length - 1)))).join(" ");
}
