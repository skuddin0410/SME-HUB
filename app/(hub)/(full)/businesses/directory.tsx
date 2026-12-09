import { Crumbs } from "@/components/zip/crumbs";
/* eslint-disable @next/next/no-img-element */
import { PAUSED } from "@/lib/paused";
import Link from "next/link";
import { OfficialMark } from "@/components/zip/official";
import { ftsQuery, getViewer } from "@/lib/hub";
import { Stars } from "@/components/business-client";
import { Ic } from "@/components/zip/ic";
import { LiveForm } from "@/components/zip/live-form";
import { FiltersShell, PickBox } from "@/components/zip/dir-filters";
import { Join } from "@/components/zip/bits";
import { getBusinessSettings } from "@/lib/business-server";
import { PROVINCES } from "@/lib/profile-extra";
import { absolute, jsonLd } from "@/lib/seo";
import { catHref, cityHref, type Landing } from "@/lib/directory-seo";
import { TAXO, catTerms } from "@/lib/categories";
import { didYouMean, relatedCategories } from "@/lib/search-help";
import { ReadyBanner } from "@/components/ready/card";
import { logDirectorySearch } from "@/app/(hub)/ready-actions";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/forsale.css";
import "@/styles/categories.css";
import "@/styles/bd-list.css";


const SIZE = 24;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => [...new Set((Array.isArray(v) ? v : v ? [v] : []).map((x) => x.trim()).filter(Boolean))];

// Update 15: icons from the master category list
const BCOL = ["#0079C4", "#B91C1C", "#047857", "#7C3AED", "#B45309", "#0E7490", "#BE185D", "#4D7C0F"];
const hsh = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

type Row = {
  id: string; slug: string; name: string; category: string; sub?: string; description: string; logo_url: string | null; cover_url: string | null;
  city: string; province: string; kind: string; rating: number | null; reviews: number; followers: number; is_open: boolean; claimable: boolean;
  official?: boolean;
};
type Facets = { total: number; open_now: number; categories: { category: string; n: number }[]; provinces: string[]; cities: { city: string; province: string; n?: number }[] };

const initials = (n: string) => {
  const w = n.replace(/[^A-Za-z0-9 ]/g, "").split(" ").filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
};

function Logo({ b }: { b: Row }) {
  return b.logo_url ? (
    <span className="av l bzav" aria-hidden="true">
      <img src={b.logo_url} alt="" />
    </span>
  ) : (
    <span className="av l bzav" aria-hidden="true" style={{ background: BCOL[hsh(b.id) % BCOL.length], color: "#fff", fontWeight: 800 }}>
      {initials(b.name)}
      </span>
  );
}

function Rating({ b }: { b: Row }) {
  return b.reviews > 0 && b.rating != null ? (
    <span className="small">
      <Stars value={Number(b.rating)} size={13} /> <strong>{Number(b.rating).toFixed(1)}</strong> <span className="muted">({b.reviews})</span>
    </span>
  ) : (
    <span className="muted small">No reviews yet</span>
  );
}

/** Update 82: every business is one row: logo, name, category and city, one line about it, rating and open or closed. No header photo. */
function Card({ b }: { b: Row }) {
  const place = b.city ? `${b.city}, ${b.province}` : b.province;
  return (
    <Link className="card bzcard bzr4" href={`/businesses/${b.slug}`}>
      <Logo b={b} />
      <span className="bzr4m">
        <span className="bzr4n">
          <strong className="bzname">{b.name}</strong>
          {b.claimable && <span className="muted small">· Unclaimed</span>}
          {b.official && <OfficialMark small />}
        </span>
        <span className="muted small">{b.category} · {place}</span>
        <span className="small bzr4d">{b.description}</span>
      </span>
      <span className="bzr4s">
        <Rating b={b} />
        <span className={`bzopen ${b.is_open ? "open" : "closed"} small`}>{b.is_open ? "Open now" : "Closed"}</span>
      </span>
    </Link>
  );
}

/** A tick-box row that is a real link, so search engines can follow it and it works without JavaScript. */
function Tick({ href, label, n, on }: { href: string; label: string; n?: number; on: boolean }) {
  return (
    <Link className="bfxrow" href={href} role="checkbox" aria-checked={on} scroll={false}>
      <span className="bfxbox" aria-hidden="true">{on && <Ic n="check" s={13} />}</span>
      <span className="bfxl" title={label}>{label}</span>
      {n != null && <span className="bfxn">({n})</span>}
    </Link>
  );
}

const cityKey = (c: { city: string; province: string }) => `${c.city}, ${c.province}`;
const splitCity = (v: string, province: string) => {
  const m = v.match(/^(.*),\s*([A-Z]{2})$/);
  return m ? { city: m[1].trim(), province: m[2] } : { city: v, province };
};

/**
 * The business directory. Also renders the category and city pages (/businesses/category/…, /businesses/city/…):
 * the same page with those filters fixed, its own heading and breadcrumbs, and a list search engines can read.
 */
export async function DirectoryPage({ sp, land }: { sp: Record<string, string | string[] | undefined>; land?: Landing }) {
  const q = one(sp.q).slice(0, 80);
  const { supabase, userId } = await getViewer();
  const settings = await getBusinessSettings();
  // Update 82: more than one category and more than one city can be ticked
  const cats = land?.category ? [land.category] : many(sp.category).filter((c) => settings.categories.includes(c)).slice(0, 8);
  const province = land?.province ?? ((PROVINCES as readonly string[]).includes(one(sp.province)) ? one(sp.province) : "");
  const cityVals = land?.city ? [cityKey({ city: land.city, province: land.province ?? province })] : many(sp.city).map((c) => c.slice(0, 80)).slice(0, 8);
  const cities = cityVals.map((v) => splitCity(v, province));
  const category = cats[0] ?? "";
  const city = cities[0]?.city ?? "";
  // a real signal for "owners near you searched for businesses like yours" (Update 3)
  if (userId && (q || category || province || city)) await logDirectorySearch(q, category, city, province);
  const open = one(sp.open) === "1";
  const sortKey = one(sp.sort);
  const sort = sortKey === "new" ? "new" : sortKey === "name" ? "name" : "rating";
  const page = Math.max(1, Number(one(sp.page)) || 1);

  // one search per category and city picked (at most 12), merged; with one of each it is a single search as before
  const combos = (cats.length ? cats : [""]).flatMap((c) => (cities.length ? cities : [{ city: "", province }]).map((pl) => ({ c, pl }))).slice(0, 12);
  const single = combos.length === 1;
  const search = async ({ c, pl }: (typeof combos)[number]) => {
    const args = { q: ftsQuery(q) ?? "", p_cat: c, p_prov: pl.province, p_city: pl.city, p_kind: "", p_open: open, p_sort: sort,
      p_limit: single ? SIZE : SIZE * page, p_offset: single ? (page - 1) * SIZE : 0 };
    // Update 15: also match specialities; until the database has the new search, fall back to the old one
    const r = await supabase.rpc("search_businesses", { ...args, p_terms: catTerms(q) });
    return ((r.error ? (await supabase.rpc("search_businesses", args)).data : r.data) ?? []) as Row[];
  };
  const [found, facetRes, saleRes] = await Promise.all([Promise.all(combos.map(search)), supabase.rpc("directory_facets"), supabase.rpc("sale_browse")]);
  let rows = found.flat();
  if (!single) {
    rows = [...new Map(rows.map((r) => [r.id, r])).values()];
    if (sort === "name") rows.sort((x, y) => x.name.localeCompare(y.name));
    else if (sort === "rating") rows.sort((x, y) => (Number(y.rating) || 0) * y.reviews - (Number(x.rating) || 0) * x.reviews || x.name.localeCompare(y.name));
    rows = rows.slice((page - 1) * SIZE, page * SIZE);
  }
  // CMS Phase 6d: the official mark (one small query for the rows shown)
  if (rows.length) {
    const { data: off } = await supabase.from("companies").select("id").in("id", rows.map((r) => r.id)).eq("official", true);
    const set = new Set(((off ?? []) as { id: string }[]).map((o) => o.id));
    rows = rows.map((r) => (set.has(r.id) ? { ...r, official: true } : r));
  }
  const forSale = ((saleRes.data ?? []) as { status: string }[]).filter((l) => l.status === "live").length;
  const facets = (facetRes.data ?? { total: 0, open_now: 0, categories: [], provinces: [], cities: [] }) as Facets;

  type St = { q: string; cats: string[]; cities: string[]; province: string; open: boolean; sort: string; page: string };
  const st: St = { q, cats, cities: cityVals, province: cities.length ? "" : province, open, sort, page: "" };
  const plainOf = (x: St) => !x.q && !x.open && x.sort === "rating" && !x.page && x.cats.length <= 1 && x.cities.length <= 1 && !x.province;
  const go = (over: Partial<St>) => {
    const x = { ...st, ...over };
    // only one category and/or one city: use the category and city pages (good for search engines)
    if (plainOf(x) && (x.cats.length || x.cities.length)) {
      const pl = x.cities.length ? splitCity(x.cities[0], "") : null;
      if (x.cats.length) return catHref(x.cats[0], pl ?? undefined);
      if (pl) return cityHref(pl.city, pl.province);
    }
    const p = new URLSearchParams();
    if (x.q) p.append("q", x.q);
    x.cats.forEach((c) => p.append("category", c));
    x.cities.forEach((c) => p.append("city", c));
    if (x.province) p.append("province", x.province);
    if (x.open) p.append("open", "1");
    if (x.sort !== "rating") p.append("sort", x.sort);
    if (x.page) p.append("page", x.page);
    const qs = p.toString();
    return qs ? `/businesses?${qs}` : "/businesses";
  };
  const href = (over: Record<string, string>) => go({ ...(over.page !== undefined ? { page: over.page } : {}), ...(over.q !== undefined ? { q: over.q } : {}) });
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  // what a typed category or city carries along: everything already chosen
  const keep: [string, string][] = [
    ...(q ? [["q", q] as [string, string]] : []),
    ...cats.map((c) => ["category", c] as [string, string]),
    ...cityVals.map((c) => ["city", c] as [string, string]),
    ...(open ? [["open", "1"] as [string, string]] : []),
    ...(sort !== "rating" ? [["sort", sort] as [string, string]] : []),
  ];
  const active: [string, string, string][] = [
    ...cats.map((c) => [c, go({ cats: st.cats.filter((x) => x !== c), page: "" }), c] as [string, string, string]),
    ...cityVals.map((c) => [c, go({ cities: st.cities.filter((x) => x !== c), page: "" }), c] as [string, string, string]),
    ...(st.province ? [[st.province, go({ province: "", page: "" }), "province"] as [string, string, string]] : []),
    ...(open ? [["Open now", go({ open: false, page: "" }), "open"] as [string, string, string]] : []),
  ];
  const clearAll = go({ cats: [], cities: [], province: "", open: false, page: "" });

  // the panel lists: the six biggest first, plus anything ticked; the rest of the 32 industries fold away
  const cn = new Map(facets.categories.map((c) => [c.category, c.n]));
  const allC = [...settings.categories].sort((x, y) => (cn.get(y) ?? 0) - (cn.get(x) ?? 0) || x.localeCompare(y));
  const topC = [...new Set([...allC.slice(0, 6), ...cats])];
  const restC = allC.filter((c) => !topC.includes(c));
  const allL = [...facets.cities].sort((x, y) => (y.n ?? 0) - (x.n ?? 0) || x.city.localeCompare(y.city));
  const topL = [...new Map([...allL.slice(0, 6), ...cities.map((c) => allL.find((l) => cityKey(l) === cityKey(c)) ?? c)].map((l) => [cityKey(l), l])).values()];
  const restL = allL.filter((l) => !topL.some((t) => cityKey(t) === cityKey(l)));

  const ld = land
    ? [
        {
          "@type": "BreadcrumbList",
          itemListElement: [["Home", "/"], ["Business Directory", "/businesses"], ...land.crumbs.slice(1).filter(([, h]) => h), [land.title, land.path]].map(
            ([name, path], i) => ({ "@type": "ListItem", position: i + 1, name: String(name), item: absolute(String(path)) }),
          ),
        },
        {
          "@type": "ItemList",
          name: land.title,
          numberOfItems: rows.length,
          itemListElement: rows.map((b, i) => ({ "@type": "ListItem", position: (page - 1) * SIZE + i + 1, url: absolute(`/businesses/${b.slug}`), name: b.name })),
        },
      ]
    : [];

  return (
    <div className="zip">
      {ld.map((x, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={jsonLd(x)} />
      ))}
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <section className="bdhero">
          <div className="bdh-in">
            {land ? (
              <>
                <Crumbs items={land.crumbs} />
                <h1>
                  {land.h1} <span className="hl">{land.h1Place}</span>
                </h1>
                <p className="lead">{land.lead}</p>
              </>
            ) : (
              <>
                <Crumbs items={[["Business Directory"]]} />
                <h1>
                  Find a Canadian small business <span className="hl">you can trust</span>
                </h1>
                <p className="lead">Search by service and place. See who is open, read member reviews, then message the business directly.</p>
              </>
            )}
            <form className="bdsearch" role="search" action="/businesses">
              <span className="bdsf">
                <Ic n="search" s={18} />
                <label className="sr" htmlFor="bdq">What are you looking for?</label>
                <input id="bdq" name="q" type="search" placeholder="Service, keyword or business name" defaultValue={q} />
              </span>
              <span className="bdsf bdwhere">
                <Ic n="home" s={18} />
                <label className="sr" htmlFor="bdwhere">Where</label>
                <select id="bdwhere" name="province" defaultValue={province}>
                  <option value="">All of Canada</option>
                  {PROVINCES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </span>
              <button type="submit" className="sr">Search</button>
            </form>
            <div className="bdstats">
              <span><b>{facets.total}</b> businesses</span>
              <span><b>{facets.categories.length}</b> categories</span>
              <span><b>{facets.provinces.length}</b> provinces</span>
              <span><b className="bzopen open">{facets.open_now}</b> open now</span>
            </div>
          </div>
          <div className="bdh-side">
            {userId ? (
              <div className="bdlist">
                <strong>Own a business?</strong>
                <span className="small">Add a free page in two minutes, or claim a listing the CanadianSME team created.</span>
                <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                  <Link className="btn" href="/businesses/new"><Ic n="store" s={15} />Add a business</Link>
                  <Link className="btn ghost" href="/businesses/mine">My Businesses</Link>
                </div>
              </div>
            ) : (
              <div className="bdlist">
                <strong>Own a business?</strong>
                <span className="small">Members can add a free business page.</span>
                <Join start>Join free</Join>
              </div>
            )}
          </div>
        </section>
        {/* Dec 3 (SK): hidden while Businesses for sale is paused (lib/paused.ts) */}
        {!PAUSED.forSale && (<>
        {/* Update 82: a slim for-sale strip: the title, the live count and the two actions on one line */}
        <section className="bfsale bfslim" aria-labelledby="bfsale-h">
          <span className="bfsk"><Ic n="key" s={20} /></span>
          <div className="bfst">
            <h2 id="bfsale-h">Buy a business that’s already running</h2>
            <p>
              {forSale > 0 ? <><b>{forSale} Canadian business{forSale === 1 ? "" : "es"}</b> {forSale === 1 ? "is" : "are"} looking for a new owner right now.</> : "Or sell yours to a buyer who will look after it."}
            </p>
          </div>
          <div className="bfsa">
            <Link className="bfsb" href="/for-sale">See businesses for sale <Ic n="right" s={15} /></Link>
            <Link className="bfsl" href="/for-sale/new">List your business</Link>
          </div>
        </section>
        </>)}
        {userId && <ReadyBanner kind="biz" />}

        <div className="bdcols">
          <aside className="bdside">
            {/* Update 82: tick boxes like a shop's filters. Category and Location fold open and closed; both can be typed into. */}
            <FiltersShell count={active.length}>
              <div className="card bzfilters bfx">
                <div className="bfxhd">
                  <h2>Filters</h2>
                  <Link className="bfxclr" href={clearAll} scroll={false}>Clear all</Link>
                </div>
                <details className="bfxsec" open>
                  <summary className="bfxh">Category<Ic n="down" s={16} /></summary>
                  <div className="bfxlist">
                    <Tick href={go({ cats: [], page: "" })} label="All categories" n={facets.total} on={!cats.length} />
                    {topC.map((c) => (
                      <Tick key={c} href={go({ cats: flip(cats, c), page: "" })} label={c} n={cn.get(c) ?? 0} on={cats.includes(c)} />
                    ))}
                  </div>
                  <details className="bfxmore">
                    <summary>Show all {TAXO.length} industries</summary>
                    <PickBox id="bdcq" name="category" label="Type a category" placeholder="Type a category" icon="search" options={allC} keep={keep} />
                    <div className="bfxlist bfxscroll">
                      {restC.map((c) => (
                        <Tick key={c} href={go({ cats: flip(cats, c), page: "" })} label={c} n={cn.get(c) ?? 0} on={cats.includes(c)} />
                      ))}
                    </div>
                    <Link className="bfxall" href="/categories">Browse all {TAXO.length} industries and their specialities →</Link>
                  </details>
                </details>
                <details className="bfxsec" open>
                  <summary className="bfxh">Location<Ic n="down" s={16} /></summary>
                  <PickBox id="bdlq" name="city" label="Type a city" placeholder="All locations" icon="pin" chevron options={allL.map(cityKey)} keep={keep} />
                  <div className="bfxlist">
                    {topL.map((l) => (
                      <Tick key={cityKey(l)} href={go({ cities: flip(st.cities, cityKey(l)), province: "", page: "" })} label={cityKey(l)} n={(l as { n?: number }).n} on={st.cities.includes(cityKey(l))} />
                    ))}
                  </div>
                  {restL.length > 0 && (
                    <details className="bfxmore">
                      <summary>Show all {allL.length} cities</summary>
                      <div className="bfxlist bfxscroll">
                        {restL.map((l) => (
                          <Tick key={cityKey(l)} href={go({ cities: flip(st.cities, cityKey(l)), province: "", page: "" })} label={cityKey(l)} n={l.n} on={st.cities.includes(cityKey(l))} />
                        ))}
                      </div>
                    </details>
                  )}
                </details>
                <details className="bfxsec" open>
                  <summary className="bfxh">Open now<Ic n="down" s={16} /></summary>
                  <div className="bfxlist">
                    <Tick href={go({ open: !open, page: "" })} label="Only places open right now" on={open} />
                  </div>
                </details>
              </div>
            </FiltersShell>
            <Link className="card bdpav bfpav" href="/pavilion">
              <span className="bfpvtop">
                <span className="bfpvi"><Ic n="flag" s={18} /></span>
                <span className="bfnew">New</span>
              </span>
              <strong>Made in Canada Pavilion</strong>
              <span className="bfpvd">Canadian manufacturers, services and AI tools in one place.</span>
              <span className="bfpvb">Visit the pavilion <Ic n="right" s={14} /></span>
            </Link>
          </aside>

          <section className="bdmain">
            <div className="bdbar">
              <div className="stack grow" style={{ gap: 6, minWidth: 0 }}>
                <h2 className="bdcount" aria-live="polite">
                  {rows.length}{rows.length === SIZE ? "+" : ""} business{rows.length === 1 ? "" : "es"}
                  {q ? ` for “${q}”` : ""}
                </h2>
                {active.length > 0 && (
                  <div className="chips" aria-label="Active filters">
                    {active.map(([l, h, k]) => (
                      <Link key={k + l} className="chip" aria-current="true" href={h} scroll={false} style={{ textDecoration: "none" }}>
                        {l} ×
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <LiveForm>
                {keep.filter(([k]) => k !== "sort").map(([k, v], i) => (
                  <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
                ))}
                <label className="sr" htmlFor="bdsort">Sort</label>
                <select id="bdsort" name="sort" className="field" style={{ width: "auto", minHeight: 38 }} defaultValue={sort}>
                  <option value="rating">Recommended</option>
                  <option value="new">Newest</option>
                  <option value="name">Name, A to Z</option>
                </select>
              </LiveForm>
            </div>

            {rows.length === 0 ? (
              <div className="card bdempty">
                <span className="sq big"><Ic n="search" s={22} /></span>
                <strong>{q ? `No businesses match “${q}”.` : "No businesses match."}</strong>
                {/* Update 65 (review item 14): a spelling suggestion, related categories, and one-click filter removal */}
                {q && didYouMean(q) && <p>Did you mean <Link href={href({ q: didYouMean(q)!, page: "" })} style={{ fontWeight: 700 }}>{didYouMean(q)}</Link>?</p>}
                {q && relatedCategories(q, settings.categories).length > 0 && (
                  <div className="row" style={{ flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
                    <span className="muted small">Related:</span>
                    {relatedCategories(q, settings.categories).map((c) => <Link key={c} className="chip" href={go({ q: "", cats: [c], page: "" })}>{c}</Link>)}
                  </div>
                )}
                {active.length > 0 && (
                  <div className="row" style={{ flexWrap: "wrap", justifyContent: "center", gap: 6 }}>
                    <span className="muted small">Remove a filter:</span>
                    {active.map(([l, h, k]) => <Link key={k + l} className="chip" href={h}>{l} ✕</Link>)}
                  </div>
                )}
                <p className="muted">Try fewer words, another city, or all of Canada.</p>
                <Link className="btn" href="/businesses">Clear search and filters</Link>
              </div>
            ) : (
              <div className="bzlist">
                {rows.map((b) => (
                  <Card key={b.id} b={b} />
                ))}
              </div>
            )}
            <div className="row" style={{ justifyContent: "center", gap: 10 }}>
              {page > 1 && <Link className="btn ghost sm" href={href({ page: String(page - 1) })}>Newer</Link>}
              {rows.length === SIZE && <Link className="btn ghost sm" rel="next" href={href({ page: String(page + 1) })}>Show more</Link>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
