"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setUpAccount } from "@/app/auth/actions";
import { PROVINCES } from "@/lib/auth/provinces";
import { ClockIcon, Err, PasswordField, Spin } from "./fields";

type Errs = { password?: string; confirm?: string; terms?: string; province?: string; form?: string };

/** The one-time set-up form for an owner the SMB Circle team added: their password, the Terms, and the optional newsletter. */
export function SetupForm({ token, first, email, needsProvince = false }: { token: string; first: string; email: string; needsProvince?: boolean }) {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [terms, setTerms] = useState(false);
  const [news, setNews] = useState(false);
  const [province, setProvince] = useState("");
  const [errs, setErrs] = useState<Errs>({});
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrs({});
    setBusy(true);
    const res = await setUpAccount({ token, password: pw, confirm: pw2, terms, newsletter: news, ...(needsProvince ? { province } : {}) });
    if (res.ok) {
      router.replace(`/auth/login?notice=setup-done&email=${encodeURIComponent(res.email)}&next=${encodeURIComponent("/businesses/mine")}`);
      return;
    }
    setBusy(false);
    if (res.error.startsWith("This link has expired")) return setExpired(true);
    const field = res.field ?? "form";
    setErrs({ [field]: res.error });
    document.getElementById(field === "password" ? "pw" : field === "confirm" ? "pw2" : field === "terms" ? "tm" : field === "province" ? "pr" : "pw")?.focus();
  };

  if (expired) return <SetupExpired />;
  return (
    <section className="card">
      <div>
        <h1 id="h">{first ? `Welcome, ${first}` : "Welcome to SMB Circle"}</h1>
        <p className="sub">The SMB Circle team added your business. Choose a password for <span className="mail">{email}</span> to finish setting up your account.</p>
        <form onSubmit={submit} noValidate>
          {errs.form && <div className="alert e" role="alert"><span>{errs.form}</span></div>}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <PasswordField id="pw" label="Password" value={pw} onChange={(v) => { setPw(v); setErrs((x) => ({ ...x, password: "" })); }} error={errs.password} email={email} meter />
          <PasswordField id="pw2" label="Type it again" value={pw2} onChange={(v) => { setPw2(v); setErrs((x) => ({ ...x, confirm: "" })); }} error={errs.confirm} />
          {needsProvince && (
            <div className="f">
              <label className="l" htmlFor="pr">Province or territory</label>
              <select className="t" id="pr" value={province} onChange={(e) => { setProvince(e.target.value); setErrs((x) => ({ ...x, province: "" })); }} aria-invalid={errs.province ? "true" : "false"} aria-describedby="pr-err">
                <option value="">Choose…</option>
                {PROVINCES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <Err id="pr">{errs.province}</Err>
            </div>
          )}
          <label className="cb">
            <input type="checkbox" id="tm" checked={terms} onChange={(e) => { setTerms(e.target.checked); setErrs((x) => ({ ...x, terms: "" })); }} aria-describedby="tm-err" />
            <span>
              I agree to the <Link href="/policies/terms" target="_blank" rel="noopener noreferrer">Terms</Link> and <Link href="/policies/community-guidelines" target="_blank" rel="noopener noreferrer">Community guidelines</Link>, and I’ve reached the age of majority where I live.
            </span>
          </label>
          <div className="er" id="tm-err" style={{ margin: "-8px 0 12px" }}>{errs.terms}</div>
          <label className="cb">
            <input type="checkbox" id="nl" checked={news} onChange={(e) => setNews(e.target.checked)} />
            <span>Email me the SMB Circle newsletter. <em style={{ fontStyle: "normal", color: "var(--muted)" }}>Optional.</em> Unsubscribe any time.</span>
          </label>
          <button className="btn p" type="submit" id="go" disabled={busy}>
            {busy ? (<><Spin />Saving</>) : "Set my password"}
          </button>
        </form>
      </div>
    </section>
  );
}

export function SetupExpired() {
  return (
    <section className="card">
      <div className="center">
        <div className="icon w"><ClockIcon /></div>
        <h1>This link can’t be used</h1>
        <p className="sub">This link has expired or was already used. Ask the SMB Circle team for a new one.</p>
        <Link className="btn p" href="/auth/login">Log in</Link>
        <p className="foot">Already set your password? <Link href="/auth/forgot-password">Reset it</Link> if you’ve forgotten it.</p>
      </div>
    </section>
  );
}
