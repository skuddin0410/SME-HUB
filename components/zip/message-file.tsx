"use client";

import { useRef, useState } from "react";
import { Download, Loader2, Paperclip, X } from "lucide-react";
import { dropMessageFile, uploadMessageFile } from "@/lib/upload";
import { fileIcon, fileLabel, MESSAGE_FILE_ACCEPT, type MessageFile } from "@/lib/message-files";

/** Dec 4: a file waiting to be sent: uploading, or ready. `preview` is a local picture of a photo. */
export type Attached = { path: string; name: string; size: number; type: string; preview?: string | null; busy?: boolean };

/**
 * The paperclip and the chip above the message box. Picking a file uploads it straight away (so Send is instant);
 * taking it back removes the upload. One file per message.
 */
export function useAttachment(onError: (msg: string | null) => void) {
  const [att, setAtt] = useState<Attached | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  const pick = async (file: File) => {
    const n = ++run.current;
    onError(null);
    if (att?.path && !att.busy) void dropMessageFile(att.path);
    const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    setAtt({ path: "", name: file.name, size: file.size, type: file.type, preview, busy: true });
    try {
      const up = await uploadMessageFile(file);
      if (n !== run.current) return void dropMessageFile(up.path); // replaced or removed while uploading
      setAtt({ ...up, preview, busy: false });
    } catch (e) {
      if (n !== run.current) return;
      setAtt(null);
      onError(e instanceof Error ? e.message : "The file didn’t upload. Try again.");
    }
  };
  const remove = () => {
    run.current++;
    if (att?.path) void dropMessageFile(att.path);
    if (att?.preview) URL.revokeObjectURL(att.preview);
    setAtt(null);
  };
  /** after sending: forget it without deleting the (now sent) upload */
  const clear = () => { run.current++; setAtt(null); };

  const button = (
    <>
      <input
        ref={input}
        type="file"
        accept={MESSAGE_FILE_ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void pick(f);
        }}
      />
      <button type="button" className="mfatt" aria-label="Attach a file" title="Attach a file (up to 25 MB)" onClick={() => input.current?.click()}>
        <Paperclip size={18} aria-hidden="true" />
      </button>
    </>
  );
  const chip = att ? (
    <div className={`mfchip${att.busy ? " busy" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {att.preview ? <img src={att.preview} alt="" /> : <span className="mftag">{fileIcon(att.type || null)}</span>}
      <span className="mft">
        <b>{att.name}</b>
        <small>{att.busy ? <><Loader2 size={12} className="animate-spin" aria-hidden="true" /> Uploading…</> : fileLabel(att.size)}</small>
      </span>
      <button type="button" className="mfx" aria-label={`Remove ${att.name}`} onClick={remove}><X size={14} aria-hidden="true" /></button>
    </div>
  ) : null;

  /** a send that failed: put the file back above the box */
  const restore = (a: Attached) => { run.current++; setAtt(a); };
  return { att, ready: !!att && !att.busy, busy: !!att?.busy, button, chip, clear, pick, restore };
}

/** A sent file inside a message: photos show small (tap to open), other files as a card with Download. */
export function FileInMessage({ id, biz = false, file, pending = false }: { id: string; biz?: boolean; file: MessageFile & { preview?: string | null }; pending?: boolean }) {
  if (!file.file_name) return null;
  const href = `/api/message-file/${id}${biz ? "?biz=1" : ""}`;
  const dl = `/api/message-file/${id}?${biz ? "biz=1&" : ""}dl=1`;
  const image = /^image\//.test(file.file_type ?? "");
  if (image) {
    const src = pending ? file.preview : href;
    return src ? (
      <a className="mfimg" href={pending ? undefined : href} target="_blank" rel="noopener" aria-label={`Open ${file.file_name}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={file.file_name} loading="lazy" />
      </a>
    ) : null;
  }
  return (
    <div className="mfcard">
      <span className="mftag">{fileIcon(file.file_type)}</span>
      <span className="mft">
        {pending ? <b>{file.file_name}</b> : <a href={href} target="_blank" rel="noopener"><b>{file.file_name}</b></a>}
        <small>{file.file_size ? fileLabel(file.file_size) : ""}</small>
      </span>
      {!pending && <a className="mfdl" href={dl} aria-label={`Download ${file.file_name}`}><Download size={16} aria-hidden="true" /></a>}
    </div>
  );
}
