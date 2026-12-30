"use client";
import { useEffect, useState } from "react";
import { Ic } from "@/components/zip/ic";
import { draftReply, missing, payReminder, readNeed, type Brief, type HelperId, type Tone } from "@/lib/helpers";
import { cents, gst, TXR, tlM, tlN } from "@/lib/tools/data";

/** The eight AI helpers as clickable demos. Everything runs in the browser on sample data; nothing is sent or saved. */
export function HelperDemo({ id }: { id: HelperId }) {
  const D = { quotes: Quotes, inbox: Inbox, followups: FollowUps, calls: Calls, billing: Billing, suppliers: Suppliers, savings: Savings, reviews: Reviews }[id];
  return <D />;
}

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="hpbox"><h2>{title}</h2>{children}</section>;
const Done = ({ children }: { children: React.ReactNode }) => <p className="hpok" role="status"><Ic n="check" s={16} />{children}</p>;
/** An editable message with one send button, which only shows what would happen. */
function Send(p: { text: string; to: string; label?: string }) {
  return <SendBox key={p.text} {...p} />; // a new draft starts a fresh box
}
function SendBox({ text, to, label = "Send" }: { text: string; to: string; label?: string }) {
  const [t, setT] = useState(text);
  const [ok, setOk] = useState(false);
  return (
    <div className="hpsend">
      <label>Message, ready to edit<textarea rows={5} value={t} onChange={(e) => { setT(e.target.value); setOk(false); }} /></label>
      {ok ? <Done>In the real version, this goes to {to}.</Done> : <button type="button" className="btn" disabled={!t.trim()} onClick={() => setOk(true)}>{label}<Ic n="right" s={15} /></button>}
    </div>
  );
}
function Pick<T extends string>({ label, all, v, set }: { label: string; all: readonly (readonly [T, string])[]; v: T; set: (v: T) => void }) {
  return <div className="hppick" role="group" aria-label={label}>{all.map(([k, n]) => <button key={k} type="button" aria-pressed={k === v} onClick={() => set(k)}>{n}</button>)}</div>;
}

const SELLERS = [
  { n: "Maple Supply Co.", c: "Mississauga, ON", f: 1.04, d: 5, note: "Delivery included" },
  { n: "Northside Makers", c: "Hamilton, ON", f: 0.93, d: 9, note: "Pickup, or delivery for a fee" },
  { n: "Lakeview Trade", c: "Kingston, ON", f: 1.13, d: 3, note: "Fastest, with a free sample" },
];
const REQS = [
  { w: "40 lunch boxes, every Tuesday", c: "Toronto", b: "Office of 40 people", p: 560 },
  { w: "Custom labels for 1,000 jars", c: "Hamilton", b: "Jam maker", p: 340 },
  { w: "Bookkeeper for a 5-person shop", c: "Ottawa", b: "Bike repair shop", p: 380 },
];
function Quotes() {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [text, setText] = useState("500 printed boxes by March 10 in Toronto");
  const [brief, setBrief] = useState<Brief | null>(null);
  const [step, setStep] = useState<"ask" | "brief" | "quotes">("ask");
  const [won, setWon] = useState<string | null>(null);
  const [req, setReq] = useState(0);
  const [price, setPrice] = useState(String(REQS[0].p));
  useEffect(() => {
    // the sentence typed on Home comes along
    try { const n = sessionStorage.getItem("smbc.need"); if (n) { sessionStorage.removeItem("smbc.need"); setText(n); setBrief(readNeed(n)); setStep("brief"); } } catch { /* storage can be off */ }
    if (new URLSearchParams(location.search).get("side") === "sell") setSide("sell");
  }, []);
  const total = brief ? brief.unit * (brief.qty ?? 1) : 0;
  const quotes = SELLERS.map((s) => ({ ...s, price: cents(total * s.f) }));
  const low = Math.min(...quotes.map((q) => q.price)), fast = Math.min(...quotes.map((q) => q.d));
  const set = (k: "qty" | "by" | "where", v: string) => brief && setBrief({ ...brief, [k]: k === "qty" ? tlN(v) || null : v || null });
  return (
    <>
      <Pick label="Your side" v={side} set={setSide} all={[["buy", "I want to buy"], ["sell", "I want to sell"]]} />
      {side === "buy" ? (
        <>
          <Card title="1. Say what you need">
            <form className="hprow" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; setBrief(readNeed(text)); setStep("brief"); setWon(null); }}>
              <input aria-label="What you need" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} /><button className="btn" type="submit" disabled={!text.trim()}>Make my request</button>
            </form>
          </Card>
          {brief && step !== "ask" && (
            <Card title="2. Check your request">
              <p className="hpneed">{brief.what}</p>
              <div className="hpfields">
                <label>Type<input value={brief.cat} onChange={(e) => setBrief({ ...brief, cat: e.target.value })} /></label>
                <label>How many<input inputMode="numeric" value={brief.qty ?? ""} onChange={(e) => set("qty", e.target.value)} /></label>
                <label>Needed by<input value={brief.by ?? ""} onChange={(e) => set("by", e.target.value)} /></label>
                <label>City<input value={brief.where ?? ""} onChange={(e) => set("where", e.target.value)} /></label>
              </div>
              {missing(brief).length > 0 && <p className="hpask"><b>Sellers will ask:</b> {missing(brief).join(" ")}</p>}
              <button type="button" className="btn" onClick={() => { setStep("quotes"); setWon(null); }}>Send to three sellers</button>
            </Card>
          )}
          {brief && step === "quotes" && (
            <Card title="3. Compare and choose">
              <div className="hpquotes">
                {quotes.map((q) => (
                  <div key={q.n} className={won === q.n ? "won" : undefined}>
                    <b>{q.n}</b><small>{q.c}</small><strong>{tlM(q.price)}</strong><span>{q.d} days</span><span>{q.note}</span>
                    <p>{q.price === low && <i className="t-green">Lowest price</i>}{q.d === fast && <i className="t-violet">Fastest</i>}</p>
                    <button type="button" className={won === q.n ? "btn on" : "btn"} onClick={() => setWon(q.n)}>{won === q.n ? "Chosen" : "Choose"}</button>
                  </div>
                ))}
              </div>
              {won && <Done>In the real version, {won} gets your details now, and the other two get a polite no.</Done>}
              <p className="hpnote">Sample sellers and prices. Sellers never pay for a lead, and only the one you choose sees your phone number.</p>
            </Card>
          )}
        </>
      ) : (
        <>
          <Card title="Buyers looking now">
            <ul className="hplist">{REQS.map((r, i) => <li key={r.w}><button type="button" aria-pressed={i === req} onClick={() => { setReq(i); setPrice(String(r.p)); }}><b>{r.w}</b><small>{r.b}, {r.c}</small></button></li>)}</ul>
          </Card>
          <Card title="Your quote">
            <div className="hpfields"><label>Your price before tax ($)<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label></div>
            <Send to="the buyer" label="Send quote" text={`Hello, we can help with this: ${REQS[req].w}. Our price is ${tlM(tlN(price))} before tax. We’re close to ${REQS[req].c} and can start this week. Would you like to see a sample first?`} />
          </Card>
        </>
      )}
    </>
  );
}

const LEADS = [
  { n: "Priya", need: "Catering for 40 people", from: "Business page", when: "2 hours ago", next: "Reply today", hot: true },
  { n: "Marc", need: "Weekly office lunches", from: "Email", when: "Yesterday", next: "Send a price", hot: true },
  { n: "Dana", need: "A birthday cake", from: "Missed call", when: "3 days ago", next: "Follow up", hot: false },
  { n: "Omar", need: "Holiday trays", from: "Three-quote request", when: "Last week", next: "Ask if they decided", hot: false },
];
const TONES = [["friendly", "Friendly"], ["short", "Short"], ["formal", "Formal"]] as const;
function Inbox() {
  const [i, setI] = useState(0);
  const [tone, setTone] = useState<Tone>("friendly");
  const l = LEADS[i];
  return (
    <div className="hptwo">
      <Card title="Your customers">
        <ul className="hplist">{LEADS.map((x, k) => <li key={x.n}><button type="button" aria-pressed={k === i} onClick={() => setI(k)}><b>{x.n}: {x.need}</b><small>{x.from}, {x.when.toLowerCase()}</small><i className={x.hot ? "t-red" : "t-yellow"}>{x.next}</i></button></li>)}</ul>
      </Card>
      <Card title={`Reply to ${l.n}`}>
        <Pick label="Tone" v={tone} set={setTone} all={TONES} />
        <Send to={l.n} text={draftReply(l.n, l.need, tone)} />
      </Card>
    </div>
  );
}

const STEPS = [
  { d: 2, t: "Quick check", m: "Hi Marc, did you get my quote for the weekly lunches? I’m happy to answer any questions." },
  { d: 5, t: "Something useful", m: "Hi Marc, here is a sample menu for a team your size. Would Tuesday work for a free tasting?" },
  { d: 10, t: "Last polite note", m: "Hi Marc, I’ll close this quote on Friday so I can plan my week. If the timing is wrong, just tell me when to check back." },
];
function FollowUps() {
  const [on, setOn] = useState([true, true, true]);
  const [i, setI] = useState(0);
  const [replied, setReplied] = useState(false);
  return (
    <>
      <Card title="Quote sent to Marc for weekly office lunches">
        <div className="hpsteps">
          {STEPS.map((s, k) => (
            <div key={s.d} className={k === i ? "sel" : undefined}>
              <button type="button" onClick={() => setI(k)} aria-pressed={k === i}><b>Day {s.d}</b><small>{s.t}</small></button>
              <label><input type="checkbox" checked={on[k] && !replied} disabled={replied} onChange={() => setOn(on.map((v, x) => (x === k ? !v : v)))} />{replied ? "Stopped" : on[k] ? "On" : "Off"}</label>
            </div>
          ))}
        </div>
        <button type="button" className="btn line" onClick={() => setReplied(!replied)}>{replied ? "Start again" : "Pretend Marc replied"}</button>
        {replied && <Done>Marc answered, so every reminder stops by itself.</Done>}
      </Card>
      <Card title={`Message for day ${STEPS[i].d}`}><Send to="Marc, only after you approve it" label="Approve" text={STEPS[i].m} /></Card>
    </>
  );
}

function Calls() {
  const [biz, setBiz] = useState("Sunrise Catering");
  const [when, setWhen] = useState<"busy" | "closed">("busy");
  const [rang, setRang] = useState(false);
  const msg = when === "busy" ? `Hi, this is ${biz}. Sorry I missed you, I’m with a customer. What can I help you with? Reply here and I’ll answer today.` : `Hi, this is ${biz}. We’re closed right now and open at 9 am. What do you need? Reply here and you’ll be first in the morning.`;
  return (
    <div className="hptwo">
      <Card title="Set it up once">
        <div className="hpfields"><label>Business name<input value={biz} maxLength={40} onChange={(e) => setBiz(e.target.value)} /></label></div>
        <Pick label="Situation" v={when} set={(v) => { setWhen(v); setRang(false); }} all={[["busy", "You’re busy"], ["closed", "You’re closed"]]} />
        <button type="button" className="btn" onClick={() => setRang(true)}>Try a missed call</button>
        <p className="hpnote">Texts cost money each time, so a paid plan would include a set number per month.</p>
      </Card>
      <Card title="What the caller sees">
        <div className="hpphone" aria-live="polite">
          {rang ? <><p className="bubsys">Missed call</p><p className="bubout">{msg}</p><p className="bubin">Hi! Can you cater for 25 people on Friday?</p><p className="bubsys">Added to your lead inbox</p></> : <p className="bubsys">Press “Try a missed call”</p>}
        </div>
      </Card>
    </div>
  );
}

function Billing() {
  const [who, setWho] = useState("Priya");
  const [prov, setProv] = useState("ON");
  const [rows, setRows] = useState([{ t: "Lunch for 40 people", p: "720" }, { t: "Delivery", p: "35" }]);
  const [late, setLate] = useState<"3" | "14" | "45">("3");
  const net = cents(rows.reduce((a, r) => a + Math.max(0, tlN(r.p)), 0));
  const g = gst(prov, net, "add");
  return (
    <>
      <Card title="Quote">
        <div className="hpfields">
          <label>Customer<input value={who} maxLength={40} onChange={(e) => setWho(e.target.value)} /></label>
          <label>Province<select value={prov} onChange={(e) => setProv(e.target.value)}>{TXR.map((x) => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></label>
        </div>
        {rows.map((r, i) => (
          <div key={i} className="hpline">
            <input aria-label={`Item ${i + 1}`} value={r.t} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, t: e.target.value } : x)))} />
            <input aria-label={`Price of item ${i + 1}`} inputMode="decimal" value={r.p} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, p: e.target.value } : x)))} />
            <button type="button" className="btn line sm" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label={`Remove item ${i + 1}`}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn line sm" disabled={rows.length >= 8} onClick={() => setRows([...rows, { t: "", p: "" }])}>Add a line</button>
        <dl className="hptotal"><div><dt>Before tax</dt><dd>{tlM(net)}</dd></div><div><dt>{g.r[4] === "HST" ? "HST" : "GST"}</dt><dd>{tlM(g.gst)}</dd></div>{g.pv > 0 && <div><dt>{g.r[4]}</dt><dd>{tlM(g.pv)}</dd></div>}<div><dt>Total</dt><dd>{tlM(g.tot)}</dd></div></dl>
      </Card>
      <Card title="If they pay late">
        <Pick label="How late" v={late} set={setLate} all={[["3", "3 days late"], ["14", "14 days late"], ["45", "45 days late"]]} />
        <Send to={who || "your customer"} label="Approve reminder" text={payReminder(who || "there", tlM(g.tot), Number(late))} />
      </Card>
    </>
  );
}

const SUP = [
  ["Printed boxes and mailers", "Prairie Box Works", "Winnipeg, MB", "Packaging"], ["Glass jars and lids", "Harbour Glass", "Halifax, NS", "Packaging"], ["Uniforms and T-shirts", "Stitch North", "Montréal, QC", "Clothing"],
  ["Office coffee, roasted weekly", "Foothills Roasters", "Calgary, AB", "Food"], ["Labels and stickers", "Label Lane", "Hamilton, ON", "Printing"], ["Signs and banners", "Bright Coast Signs", "Surrey, BC", "Printing"], ["Cleaning products", "Clearwater Supply", "London, ON", "Cleaning"],
] as const;
function Suppliers() {
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = SUP.filter((s) => words.every((w) => s.join(" ").toLowerCase().includes(w.length > 3 ? w.replace(/s$/, "") : w)));
  return (
    <Card title="What do you buy today from outside Canada?">
      <div className="hprow"><input aria-label="Product" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: labels" /></div>
      <div className="hppick">{["boxes", "labels", "shirts", "coffee", "signs"].map((w) => <button key={w} type="button" onClick={() => setQ(w)}>{w}</button>)}</div>
      <div className="hpquotes">
        {hit.map(([what, n, c]) => <div key={n}><b>{n}</b><small>{c}</small><span>{what}</span><button type="button" className={saved.includes(n) ? "btn on" : "btn"} onClick={() => setSaved(saved.includes(n) ? saved.filter((x) => x !== n) : [...saved, n])}>{saved.includes(n) ? "Asked for a price" : "Ask for a price"}</button></div>)}
      </div>
      {!hit.length && <p className="hpask">No match in this small sample. In the real version, your request goes out to all members.</p>}
    </Card>
  );
}

const DEALS: [string, number, number][] = [["Shipping", 200, 15], ["Printing", 80, 20], ["Software", 150, 10], ["Insurance", 180, 5], ["Phone and internet", 160, 10]];
function Savings() {
  const [m, setM] = useState(DEALS.map((d) => String(d[1])));
  const save = cents(DEALS.reduce((a, d, i) => a + (Math.max(0, tlN(m[i])) * d[2]) / 100, 0));
  return (
    <>
      <Card title="What do you spend each month?">
        {DEALS.map((d, i) => <label key={d[0]} className="hpspend"><span>{d[0]}<small>{d[2]}% off (example)</small></span><input inputMode="decimal" value={m[i]} onChange={(e) => setM(m.map((v, k) => (k === i ? e.target.value : v)))} /></label>)}
      </Card>
      <div className="hpbig"><span>You could save</span><b>{tlM(cents(save * 12), 0)}</b><span>a year, or {tlM(save)} a month. A C$25 plan costs C$300 a year.</span></div>
      <p className="hpnote">These discounts are examples. Each one needs a signed partner before it is offered.</p>
    </>
  );
}

const REPLIES = { good: ["Great food and on time. Will order again!", "Thank you so much! We loved cooking for your team, and we’ll be ready for the next one."], bad: ["Order came 40 minutes late.", "I’m sorry your order was late. That is not good enough. Please message me so I can make it right, and I’ll check what went wrong that day."] } as const;
function Reviews() {
  const [k, setK] = useState<"good" | "bad">("good");
  return (
    <>
      <Card title="Ask after every job"><Send to="Priya, one day after delivery" text="Hi Priya, thank you for your order. Would you leave us an honest review? It takes one minute, and good or bad, it helps us improve." /><p className="hpnote">Every customer gets the same request, and there is no reward for a good review.</p></Card>
      <Card title="Reply to a review">
        <Pick label="Review" v={k} set={setK} all={[["good", "Happy customer"], ["bad", "Unhappy customer"]]} />
        <blockquote>{REPLIES[k][0]}</blockquote>
        <Send to="the review page" label="Approve reply" text={REPLIES[k][1]} />
      </Card>
    </>
  );
}
