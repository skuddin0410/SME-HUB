/**
 * CMS review R2 (Dec 10, SK): city spelling checks for business pages. Compared with a list of Canadian cities; a city
 * that isn't on the list is left alone (small towns are fine). Pure, so it is tested.
 */

const CITIES = [
  "Toronto", "Montréal", "Calgary", "Ottawa", "Edmonton", "Mississauga", "Winnipeg", "Vancouver", "Brampton", "Hamilton",
  "Québec City", "Surrey", "Laval", "Halifax", "London", "Markham", "Vaughan", "Gatineau", "Saskatoon", "Longueuil",
  "Kitchener", "Burnaby", "Windsor", "Regina", "Richmond", "Richmond Hill", "Oakville", "Burlington", "Greater Sudbury",
  "Sherbrooke", "Oshawa", "Saguenay", "Lévis", "Barrie", "Abbotsford", "Coquitlam", "Trois-Rivières", "St. Catharines",
  "Guelph", "Cambridge", "Whitby", "Kelowna", "Kingston", "Ajax", "Langley", "Saanich", "Terrebonne", "Milton",
  "St. John's", "Thunder Bay", "Waterloo", "Delta", "Chatham-Kent", "Red Deer", "Strathcona County", "Brantford",
  "Saint-Jean-sur-Richelieu", "Cape Breton", "Lethbridge", "Clarington", "Pickering", "Nanaimo", "Kamloops", "Niagara Falls",
  "North Vancouver", "Victoria", "Brossard", "Repentigny", "Newmarket", "Chilliwack", "Maple Ridge", "Peterborough",
  "Kawartha Lakes", "Prince George", "Sault Ste. Marie", "Sarnia", "Wood Buffalo", "New Westminster", "Châteauguay",
  "Saint-Jérôme", "Drummondville", "Saint John", "Caledon", "St. Albert", "Granby", "Medicine Hat", "Grande Prairie",
  "Moncton", "Fredericton", "Charlottetown", "Whitehorse", "Yellowknife", "Iqaluit", "Airdrie", "Halton Hills",
  "Port Coquitlam", "Belleville", "North Bay", "Cornwall", "Welland", "Moose Jaw", "Brandon", "Prince Albert", "Dartmouth",
];
const PROVINCES = ["ontario", "quebec", "british columbia", "alberta", "manitoba", "saskatchewan", "nova scotia", "new brunswick",
  "newfoundland", "newfoundland and labrador", "prince edward island", "yukon", "northwest territories", "nunavut", "canada",
  "ab", "bc", "mb", "nb", "nl", "ns", "nt", "nu", "on", "pe", "qc", "sk", "yt"];

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const BY_PLAIN = new Map(CITIES.map((c) => [plain(c), c]));

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** What looks wrong with a business's city, and the spelling to change it to (null when a person must decide). */
export function cityCheck(raw: string | null | undefined): { issue: string; fix: string | null } | null {
  const city = (raw ?? "").trim();
  if (!city) return null;
  const p = plain(city);
  if (PROVINCES.includes(p)) return { issue: "A province, not a city", fix: null };
  const known = BY_PLAIN.get(p);
  if (known) {
    // accents are a matter of taste ("Montreal" is fine); capitals are not ("halifax", "MISSISSAUGA")
    const same = plain(known) === p && (city === known || city === known.normalize("NFD").replace(/[̀-ͯ]/g, ""));
    return same ? null : { issue: "Capital letters", fix: known };
  }
  if (p.length < 5) return null;
  let best: string | null = null, bestD = 3;
  for (const [k, c] of BY_PLAIN) {
    if (Math.abs(k.length - p.length) > 2 || k[0] !== p[0]) continue; // a typo rarely changes the first letter
    const dd = distance(p, k);
    if (dd < bestD) { bestD = dd; best = c; }
  }
  // short names need a closer match ("Hilton" is not "Milton")
  return best && bestD <= (p.length <= 6 ? 1 : 2) && bestD > 0 ? { issue: "City looks misspelled", fix: best } : null;
}

export function categoryCheck(category: string | null | undefined): string | null {
  const c = plain(category ?? "");
  return c === "other" || c.includes("something else") ? "Category: Other / Something else" : null;
}
