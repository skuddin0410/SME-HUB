"use client";

import { askConfirm } from "@/components/cms/confirm";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy, Download, FileSpreadsheet, Upload, X } from "lucide-react";
import {
  cancelImport, checkImport, finishImport, newOwnerLink, runImportChunk, startImport,
  type CheckResult, type PreviewRow, type SignIn,
} from "@/app/cms/(console)/businesses/import/actions";
import { Badge, BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, Card, Empty, TABLE, TD, TD_ACT, TH, TH_ACT } from "@/components/cms/ui";

/**
 * CMS › Businesses › Import from Excel. One page that moves through four screens: Upload → Preview (the check) →
 * Importing → Results. The set-up links exist only in this component's state: they are shown once, and the page
 * asks before it is left while they're on screen.
 */
export type HistoryJob = {
  id: string; created_at: string; created_by: string; created_by_name: string; file_name: string;
  row_count: number; draft: boolean; status: "checked" | "importing" | "done" | "rolled_back"; error: string | null;
};
type Run = { jobId: string; total: number; done: number; stage: "accounts" | "pages"; error?: string; startedAt: number; draft: boolean };
type Outcome = { kind: "done"; signIns: SignIn[]; seconds: number; draft: boolean } | { kind: "undone"; reason: string } | { kind: "failed"; reason: string };

const MAX = 2 * 1024 * 1024;
const HUB = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Toronto" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
// which file columns each preview column shows, so a problem outlines the right cell
const CELL_KEYS: Record<string, string[]> = {
  company: ["name"], owner: ["ownerFirst", "ownerLast", "ownerTitle"], email: ["ownerEmail"],
  category: ["category", "sub", "kind"], city: ["city", "province", "postal", "street"], logo: ["logoUrl", "coverUrl"],
};

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label = "Copy", className = BTN_OUTLINE, name }: { text: string; label?: string; className?: string; name?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`${className} whitespace-nowrap`}
      aria-label={name}
      onClick={async () => {
        if (await copy(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        }
      }}
    >
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {done ? "Copied" : label}
    </button>
  );
}

export function ownerMessage(s: SignIn, draft: boolean) {
  const first = s.owner.split(" ")[0] || "there";
  const hub = HUB || (typeof window !== "undefined" ? window.location.origin : "");
  const page = !draft && s.companySlug && hub ? `: ${hub}/businesses/${s.companySlug}` : "";
  return [
    `Hi ${first},`,
    "",
    `The SMB Circle team has added ${s.company} to SMB Circle${page}.`,
    "",
    "To finish setting up your account, open this link and choose your own password:",
    s.link ?? "",
    "",
    `The link works once and expires on ${s.expiresAt ? dateOf(s.expiresAt) : "in 14 days"}. You'll sign in with ${s.email}.`,
  ].join("\n");
}

async function downloadLinks(signIns: SignIn[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Set-up links");
  ws.columns = [
    { header: "Row", key: "row", width: 6 },
    { header: "Company", key: "company", width: 32 },
    { header: "Owner", key: "owner", width: 24 },
    { header: "Email", key: "email", width: 32 },
    { header: "Set-up link", key: "link", width: 70 },
    { header: "Expires", key: "expires", width: 14 },
    { header: "Business page", key: "page", width: 50 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const s of signIns) {
    ws.addRow({ row: s.rowNo, company: s.company, owner: s.owner, email: s.email, link: s.link ?? "Not made: create a new link from the member's page", expires: s.expiresAt ? dateOf(s.expiresAt) : "", page: s.companySlug ? `${HUB || window.location.origin}/businesses/${s.companySlug}` : "" });
  }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `smb-circle-set-up-links-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function downloadText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function ImportClient({ history, me, serverKey }: { history: HistoryJob[]; me: string; serverKey: boolean }) {
  const router = useRouter();
  const [screen, setScreen] = useState<"upload" | "preview" | "running" | "results">("upload");
  const [publish, setPublish] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState("");
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [dragging, setDragging] = useState(false);
  const cancelRef = useRef(false);
  const [cancelling, setCancelling] = useState(false);
  const busyRef = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // warn before leaving while an import runs, or while the set-up links are on screen
  const guard = screen === "running" || (screen === "results" && outcome?.kind === "done");
  useEffect(() => {
    if (!guard) return;
    const stop = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [guard]);

  const pick = (f: File | null | undefined) => {
    setLocalError("");
    setFile(null);
    if (!f) return;
    if (/\.xls$/i.test(f.name)) return setLocalError("This is an old .xls file. Save it as Excel Workbook (.xlsx).");
    if (!/\.xlsx$/i.test(f.name)) return setLocalError("This isn't an .xlsx file. Save it as Excel Workbook (.xlsx).");
    if (f.size === 0) return setLocalError("The file is empty.");
    if (f.size > MAX) return setLocalError("The file is bigger than 2 MB.");
    setFile(f);
  };

  const runCheck = async () => {
    if (!file || checking) return;
    setChecking(true);
    setLocalError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("draft", publish ? "false" : "true");
      const res = await checkImport(form);
      setCheck(res);
      setOnlyProblems(res.issues.some((i) => i.level === "error"));
      setConfirming(false);
      setScreen("preview");
    } catch (e) {
      setLocalError((e as Error).message || "The check didn't finish. Try again.");
    } finally {
      setChecking(false);
    }
  };

  const restart = () => {
    setScreen("upload");
    setCheck(null);
    setFile(null);
    setConfirming(false);
    setOutcome(null);
    setRun(null);
    if (input.current) input.current.value = "";
  };

  /** Starts (or continues) an import and drives it to the end: accounts 10 at a time, then pages and links. */
  const drive = async (jobId: string, total: number, draft: boolean, started: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    cancelRef.current = false;
    setCancelling(false);
    const startedAt = Date.now();
    setScreen("running");
    setRun({ jobId, total, done: 0, stage: "accounts", startedAt, draft });
    try {
      if (!started) {
        const s = await startImport(jobId);
        if ("error" in s) {
          setOutcome({ kind: "failed", reason: s.error });
          setScreen("results");
          return;
        }
      }
      for (;;) {
        if (cancelRef.current) {
          await cancelImport(jobId);
          setOutcome({ kind: "undone", reason: "Cancelled. Nothing was imported." });
          setScreen("results");
          return;
        }
        const c = await runImportChunk(jobId);
        if (c.status === "rolled_back") {
          setOutcome({ kind: "undone", reason: c.reason });
          setScreen("results");
          return;
        }
        if (c.status === "accounts_done") break;
        setRun((r) => (r ? { ...r, done: Math.max(0, total - c.left), error: undefined } : r));
        // another call (an earlier try, or another tab) is working on this import: wait for it, don't race it
        if (c.busy) await new Promise((r) => setTimeout(r, 1500));
      }
      if (cancelRef.current) {
        await cancelImport(jobId);
        setOutcome({ kind: "undone", reason: "Cancelled. Nothing was imported." });
        setScreen("results");
        return;
      }
      setRun((r) => (r ? { ...r, done: total, stage: "pages", error: undefined } : r));
      const f = await finishImport(jobId);
      if (f.status === "rolled_back") setOutcome({ kind: "undone", reason: f.reason });
      else setOutcome({ kind: "done", signIns: f.signIns, seconds: Math.round((Date.now() - startedAt) / 1000), draft });
      setScreen("results");
    } catch (e) {
      setRun((r) => (r ? { ...r, error: (e as Error).message || "The connection dropped." } : r));
    } finally {
      busyRef.current = false;
    }
  };

  const cancelRunning = async () => {
    if (!run) return;
    if (busyRef.current) {
      cancelRef.current = true; // the loop stops after the current 10 rows and undoes the import
      setCancelling(true);
      setRun({ ...run, error: undefined });
      return;
    }
    try {
      await cancelImport(run.jobId);
      setOutcome({ kind: "undone", reason: "Cancelled. Nothing was imported." });
      setScreen("results");
    } catch (e) {
      setRun({ ...run, error: (e as Error).message });
    }
  };

  const leaveResults = async () => {
    if (outcome?.kind === "done" && !(await askConfirm("Have you copied the set-up links? They can't be shown again.", { ok: "Yes, I copied them" }))) return;
    restart();
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-5">
      {!serverKey && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> The server key isn&apos;t set, so accounts can&apos;t be created. Add SUPABASE_SERVICE_ROLE_KEY in AWS Amplify, then reload this page.
        </p>
      )}

      {screen === "upload" && (
        <Card
          title="Upload a file"
          // The template is a file download (route handler), not a page, so a plain link is right here.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          actions={<a href="/cms/businesses/import/template" className={BTN_OUTLINE}><Download className="h-3.5 w-3.5" /> Download the template</a>}
        >
          <p className="text-[0.875rem] text-zinc-600">Up to 50 companies per file, .xlsx only, 2 MB at most.</p>
          <label
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
            className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15 ${dragging ? "border-blue-600 bg-blue-50/60" : "border-zinc-300 bg-zinc-50/60 hover:bg-zinc-50"}`}
          >
            <FileSpreadsheet className="h-7 w-7 text-zinc-400" aria-hidden />
            {file ? (
              <span className="text-[0.875rem] font-semibold text-zinc-900">{file.name} <span className="font-normal text-zinc-500">({Math.max(1, Math.round(file.size / 1024))} KB)</span></span>
            ) : (
              <span className="text-[0.875rem] text-zinc-700"><b>Choose a file</b> or drop it here</span>
            )}
            <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {localError && <p role="alert" className="mt-2 text-[0.875rem] font-medium text-rose-700">{localError}</p>}

          <div className="mt-4 flex items-start gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={publish}
              aria-labelledby="pub-l"
              aria-describedby="pub-d"
              onClick={() => setPublish((p) => !p)}
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 ${publish ? "bg-zinc-900" : "bg-zinc-300"}`}
            >
              <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${publish ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
            <span>
              <span id="pub-l" className="block text-[0.875rem] font-semibold text-zinc-900">{publish ? "Publish pages straight away" : "Save as drafts"}</span>
              <span id="pub-d" className="block text-[0.8125rem] text-zinc-500">{publish ? "Each business page goes live as soon as the import finishes." : "Pages are saved as drafts. Nobody sees them until they're published."}</span>
            </span>
          </div>

          <div className="mt-4">
            <button type="button" className={BTN_PRIMARY} disabled={!file || checking} onClick={runCheck}>
              <Upload className="h-4 w-4" /> {checking ? "Checking the file…" : "Check the file"}
            </button>
          </div>
          <p className="sr-only" aria-live="polite">{checking ? "Checking the file" : ""}</p>
        </Card>
      )}

      {screen === "preview" && check && (
        <Preview
          check={check}
          onlyProblems={onlyProblems}
          setOnlyProblems={setOnlyProblems}
          confirming={confirming}
          setConfirming={setConfirming}
          draft={!publish}
          canImport={serverKey}
          onBack={restart}
          onImport={() => check.jobId && drive(check.jobId, check.records, !publish, false)}
        />
      )}

      {screen === "running" && run && (
        <Card title="Importing">
          <Progress run={run} />
          {run.error && (
            <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">
              {run.error} Nothing has been lost: try again to carry on from where it stopped.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {run.error && <button type="button" className={BTN_PRIMARY} onClick={() => drive(run.jobId, run.total, run.draft, true)}>Try again</button>}
            {run.stage === "accounts" && (
              <button type="button" className={BTN_DANGER} onClick={cancelRunning} disabled={cancelling && !run.error}>
                {cancelling && !run.error ? "Cancelling…" : "Cancel and undo"}
              </button>
            )}
          </div>
          <p className="mt-3 text-[0.8125rem] text-zinc-500">Keep this page open until the import finishes.</p>
        </Card>
      )}

      {screen === "results" && outcome && <Results outcome={outcome} onDone={leaveResults} />}

      {screen === "upload" && <History history={history} me={me} onContinue={(j) => drive(j.id, j.row_count, j.draft, true)} onChanged={() => router.refresh()} />}
    </div>
  );
}

function Progress({ run }: { run: Run }) {
  const pct = run.stage === "pages" ? 90 : Math.round((run.done / Math.max(1, run.total)) * 80);
  const text = run.stage === "pages" ? "Creating pages and set-up links" : `Creating accounts: ${run.done} of ${run.total}`;
  return (
    <div>
      <p className="text-[0.875rem] font-semibold text-zinc-900" aria-live="polite">{text}</p>
      <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={text} className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100">
        <div className="h-full rounded-full bg-zinc-900 transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Preview({
  check, onlyProblems, setOnlyProblems, confirming, setConfirming, draft, canImport, onBack, onImport,
}: {
  check: CheckResult; onlyProblems: boolean; setOnlyProblems: (v: boolean) => void; confirming: boolean; setConfirming: (v: boolean) => void;
  draft: boolean; canImport: boolean; onBack: () => void; onImport: () => void;
}) {
  const rows = useMemo(() => check.rows ?? [], [check.rows]);
  const issuesByRow = useMemo(() => {
    const m = new Map<number, { id: string; column: string | null; level: "error" | "warning"; message: string }[]>();
    check.issues.forEach((i, n) => { if (i.rowNo > 1) (m.get(i.rowNo) ?? m.set(i.rowNo, []).get(i.rowNo)!).push({ id: `iss-${n}`, column: i.column, level: i.level, message: i.message }); });
    return m;
  }, [check.issues]);
  const general = check.issues.filter((i) => i.rowNo <= 1);
  const fix = rows.filter((r) => issuesByRow.get(r.rowNo)?.some((i) => i.level === "error")).length;
  const warnings = check.issues.filter((i) => i.level === "warning").length;
  const ready = rows.length - fix;
  const shown = onlyProblems ? rows.filter((r) => issuesByRow.has(r.rowNo)) : rows;
  const label = (c: string | null) => (c ? check.labels?.[c] ?? c : "");

  if (check.fileError) {
    return (
      <Card title="Check results">
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] font-medium text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {check.fileError}
        </p>
        <div className="mt-4"><button type="button" className={BTN_PRIMARY} onClick={onBack}><Upload className="h-4 w-4" /> Upload a fixed file</button></div>
      </Card>
    );
  }

  const cell = (r: PreviewRow, key: keyof typeof CELL_KEYS, value: React.ReactNode) => {
    const hits = (issuesByRow.get(r.rowNo) ?? []).filter((i) => i.column && CELL_KEYS[key].includes(i.column));
    const err = hits.some((i) => i.level === "error");
    return (
      <td className={TD}>
        <span
          className={hits.length ? `block rounded-md px-1.5 py-0.5 outline outline-2 -outline-offset-1 ${err ? "outline-rose-400 bg-rose-50/60" : "outline-amber-400 bg-amber-50/60"}` : undefined}
          aria-describedby={hits.length ? hits.map((i) => i.id).join(" ") : undefined}
          tabIndex={hits.length ? 0 : undefined}
        >
          {value || <span className="text-zinc-400">Empty</span>}
        </span>
      </td>
    );
  };

  return (
    <Card
      title="Check results"
      actions={
        <label className="flex items-center gap-2 text-[0.8438rem] font-medium text-zinc-700">
          <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="h-4 w-4" />
          Show only rows with problems
        </label>
      }
      flush
    >
      <div className="flex flex-col gap-3 p-4">
        <p className="text-[0.9375rem] font-semibold text-zinc-900" aria-live="polite">
          {ready} ready, {fix} {fix === 1 ? "needs" : "need"} fixing, {plural(warnings, "warning", "warnings")}
        </p>
        {check.seenBefore && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[0.875rem] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> This exact file was imported on {dateOf(check.seenBefore.at)} by {check.seenBefore.by}.
          </p>
        )}
        {general.map((g, i) => (
          <p key={i} className="text-[0.875rem] text-amber-900">{g.message}</p>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty>No rows with problems.</Empty>
      ) : (
        <div className="relative overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Row</th>
                <th className={TH}>Company</th>
                <th className={TH}>Owner</th>
                <th className={TH}>Email</th>
                <th className={TH}>Category</th>
                <th className={TH}>City</th>
                <th className={TH}>Logo</th>
                <th className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const list = issuesByRow.get(r.rowNo) ?? [];
                const err = list.some((i) => i.level === "error");
                return (
                  <Fragment key={r.rowNo}>
                  <tr className="align-top">
                    <td className={`${TD} tabular-nums text-zinc-500`}>{r.rowNo}</td>
                    {cell(r, "company", <span className="font-semibold text-zinc-900">{r.company}</span>)}
                    {cell(r, "owner", r.owner)}
                    {cell(r, "email", r.email)}
                    {cell(r, "category", r.category)}
                    {cell(r, "city", r.city)}
                    {cell(r, "logo", r.logo ? "Link" : "Initials")}
                    <td className={TD}>{err ? <Badge tone="rose">Needs fixing</Badge> : list.length ? <Badge tone="amber">Warning</Badge> : <Badge tone="green">Ready</Badge>}</td>
                  </tr>
                  {list.length > 0 && (
                    <tr>
                      <td colSpan={8} className={`${TD} pt-0`}>
                        <ul className="sticky left-4 grid w-[min(44rem,calc(100vw-5.5rem))] gap-1" aria-label={`Problems in row ${r.rowNo}`}>
                          {list.map((i) => (
                            <li key={i.id} id={i.id} className={`text-[0.8125rem] ${i.level === "error" ? "text-rose-700" : "text-amber-800"}`}>
                              {i.column && <b>{label(i.column)}: </b>}{i.message}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-zinc-100 p-4">
        {confirming && check.jobId ? (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4" role="group" aria-labelledby="confirm-t">
            <p id="confirm-t" className="text-[0.9375rem] font-semibold text-zinc-900">
              Create {plural(check.records, "account", "accounts")} and {plural(check.records, "business page", "business pages")}? No emails will be sent.
            </p>
            <p className="mt-1 text-[0.875rem] text-zinc-600">
              You&apos;ll get each owner&apos;s one-time set-up link at the end, to share yourself.{draft ? " The pages will be saved as drafts." : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={BTN_PRIMARY} onClick={onImport} autoFocus>Import</button>
              <button type="button" className={BTN_OUTLINE} onClick={() => setConfirming(false)}>Back</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={!check.jobId || fix > 0 || !canImport} onClick={() => setConfirming(true)}>
              Import {plural(check.records, "company", "companies")}
            </button>
            {check.issues.length > 0 && check.csv && (
              <button type="button" className={BTN_OUTLINE} onClick={() => downloadText(check.csv!, "import-problems.csv")}><Download className="h-3.5 w-3.5" /> Download problems (CSV)</button>
            )}
            <button type="button" className={BTN_OUTLINE} onClick={onBack}><Upload className="h-3.5 w-3.5" /> Upload a fixed file</button>
          </div>
        )}
        {fix > 0 && <p className="text-[0.8125rem] text-zinc-500">Fix the rows marked Needs fixing in Excel, then upload the file again. Nothing has been created.</p>}
      </div>
    </Card>
  );
}

function Results({ outcome, onDone }: { outcome: Outcome; onDone: () => void }) {
  if (outcome.kind !== "done") {
    return (
      <Card title={outcome.kind === "undone" ? "Import undone" : "The import didn't start"}>
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] font-medium text-rose-800">
          {outcome.kind === "undone" ? `Import undone: ${outcome.reason}` : outcome.reason}
        </p>
        <p className="mt-2 text-[0.8125rem] text-zinc-500">No accounts or pages were kept.</p>
        <div className="mt-4"><button type="button" className={BTN_PRIMARY} onClick={onDone}><Upload className="h-4 w-4" /> Upload a fixed file</button></div>
      </Card>
    );
  }
  const { signIns, seconds, draft } = outcome;
  const all = signIns.map((s) => [s.company, s.owner, s.email, s.link ?? "No link: create one from the member's page"].join("\t")).join("\n");
  return (
    <Card
      title={`${plural(signIns.length, "company", "companies")} imported`}
      actions={<span className="text-[0.8125rem] text-zinc-500">in {plural(seconds, "second", "seconds")}{draft ? " · saved as drafts" : ""}</span>}
      flush
    >
      <div className="flex flex-col gap-3 p-4">
        <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[0.875rem] font-medium text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>These set-up links are shown only now. Copy or download them before you leave this page. Each works once, within 14 days.</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={all} label="Copy all" />
          <button type="button" className={BTN_OUTLINE} onClick={() => downloadLinks(signIns)}><Download className="h-3.5 w-3.5" /> Download set-up links (.xlsx)</button>
        </div>
        <p className="text-[0.8125rem] text-zinc-500">Send each owner their own link by phone, text or a separate email. Delete the downloaded file once the links are shared.</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Company</th>
              <th className={TH}>Owner</th>
              <th className={TH}>Set-up link</th>
              <th className={TH}>Status</th>
              <th className={TH_ACT}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {signIns.map((s) => (
              <tr key={s.rowNo} className="group align-top hover:bg-zinc-50/70">
                <td className={TD}>
                  {s.companySlug ? (
                    <a href={`${HUB}/businesses/${s.companySlug}`} target="_blank" rel="noreferrer" className="font-semibold text-zinc-900 hover:underline">{s.company}</a>
                  ) : (
                    <span className="font-semibold text-zinc-900">{s.company}</span>
                  )}
                </td>
                <td className={TD}>
                  <span className="block">{s.owner}</span>
                  <span className="block text-[0.8125rem] text-zinc-500">{s.email}</span>
                </td>
                <td className={`${TD} max-w-[22rem]`}>
                  {s.link ? (
                    <span className="flex items-center gap-2">
                      <code className="block truncate rounded bg-zinc-100 px-1.5 py-0.5 text-[0.75rem] text-zinc-700" title={s.link}>{s.link}</code>
                      <CopyButton text={s.link} name={`Copy the set-up link for ${s.owner}`} />
                    </span>
                  ) : (
                    <span className="text-zinc-400">Not made</span>
                  )}
                </td>
                <td className={TD}>
                  {s.link ? <Badge tone="green">Ready to share</Badge> : <Badge tone="rose">Link not made</Badge>}
                  {s.expiresAt && <span className="mt-1 block text-[0.75rem] text-zinc-500">Expires {dateOf(s.expiresAt)}</span>}
                </td>
                <td className={TD_ACT}>
                  {s.link ? <CopyButton text={ownerMessage(s, draft)} label="Copy message" name={`Copy message for ${s.owner}`} /> : <NewSetupLink userId={s.userId} name={s.owner} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-zinc-100 p-4">
        <button type="button" className={BTN_PRIMARY} onClick={onDone}>Done</button>
      </div>
    </Card>
  );
}

const STATUS: Record<HistoryJob["status"], { label: string; tone: "green" | "rose" | "amber" | "zinc" }> = {
  done: { label: "Done", tone: "green" },
  rolled_back: { label: "Undone", tone: "rose" },
  importing: { label: "In progress", tone: "amber" },
  checked: { label: "Checked, not imported", tone: "zinc" },
};

function History({ history, me, onContinue, onChanged }: { history: HistoryJob[]; me: string; onContinue: (j: HistoryJob) => void; onChanged: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  return (
    <Card title="Import history" flush>
      {error && <p role="alert" className="px-4 pt-3 text-[0.875rem] font-medium text-rose-700">{error}</p>}
      {history.length === 0 ? (
        <Empty>No imports yet.</Empty>
      ) : (
        <div className="relative overflow-x-auto">
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Date</th>
                <th className={TH}>Admin</th>
                <th className={TH}>File</th>
                <th className={TH}>Rows</th>
                <th className={TH}>Status</th>
                <th className={TH_ACT}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {history.map((j) => (
                <tr key={j.id} className="group align-top hover:bg-zinc-50/70">
                  <td className={`${TD} whitespace-nowrap`}>{dateOf(j.created_at)}</td>
                  <td className={TD}>{j.created_by_name || "An admin"}</td>
                  <td className={`${TD} max-w-[16rem] truncate`} title={j.file_name}>{j.file_name}</td>
                  <td className={`${TD} tabular-nums`}>{j.row_count}</td>
                  <td className={TD}>
                    <Badge tone={STATUS[j.status].tone}>{STATUS[j.status].label}</Badge>
                    {j.draft && j.status === "done" && <span className="ml-1.5 text-[0.75rem] text-zinc-500">drafts</span>}
                    {j.error && <span className="mt-1 block max-w-[22rem] text-[0.75rem] text-zinc-500">{j.error}</span>}
                  </td>
                  <td className={TD_ACT}>
                    {j.status === "importing" && j.created_by === me && (
                      <span className="flex flex-wrap gap-2">
                        <button type="button" className={BTN_PRIMARY} onClick={() => onContinue(j)}>Continue</button>
                        <button
                          type="button"
                          className={BTN_DANGER}
                          disabled={busy === j.id}
                          onClick={async () => {
                            if (!(await askConfirm("Undo this import? Its accounts and pictures are deleted."))) return;
                            setBusy(j.id);
                            setError("");
                            try {
                              await cancelImport(j.id);
                              onChanged();
                            } catch (e) {
                              setError((e as Error).message);
                            } finally {
                              setBusy("");
                            }
                          }}
                        >
                          Cancel and undo
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** "Create new link" for one imported owner (CMS member page and import results). The link is shown once, in a dialog. */
export function NewSetupLink({ userId, name }: { userId: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ link: string; expiresAt: string } | null>(null);
  const [error, setError] = useState("");
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (made) close.current?.focus();
  }, [made]);
  return (
    <>
      <button
        type="button"
        className={BTN_OUTLINE}
        disabled={busy}
        onClick={async () => {
          if (!(await askConfirm(`Create a new set-up link for ${name || "this owner"}? Any earlier link stops working.`))) return;
          setBusy(true);
          setError("");
          try {
            setMade(await newOwnerLink(userId));
          } catch (e) {
            setError((e as Error).message || "The link couldn't be made. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Creating…" : "Create new link"}
      </button>
      {error && <p role="alert" className="mt-1.5 text-[0.8125rem] font-medium text-rose-700">{error}</p>}
      {made && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4" onKeyDown={(e) => e.key === "Escape" && setMade(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="nl-t" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2 id="nl-t" className="text-[1rem] font-bold text-zinc-900">New set-up link for {name || "this owner"}</h2>
              <button ref={close} type="button" aria-label="Close" className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100" onClick={() => setMade(null)}><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[0.8438rem] text-amber-950">
              This link is shown only now. It works once and expires on {dateOf(made.expiresAt)}. Any earlier link no longer works.
            </p>
            <code className="mt-3 block break-all rounded-lg bg-zinc-100 px-3 py-2 text-[0.8125rem] text-zinc-800">{made.link}</code>
            <div className="mt-4 flex flex-wrap gap-2">
              <CopyButton text={made.link} label="Copy link" className={BTN_PRIMARY} />
              <button type="button" className={BTN_OUTLINE} onClick={() => setMade(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
