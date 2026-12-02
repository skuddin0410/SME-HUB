"use client";

import { useRef, useState } from "react";
import { Ic } from "@/components/zip/ic";

/**
 * Update 82: the directory's filter panel.
 * On computers it is always open. On phones it folds behind a "Filters" button so the list comes first.
 */
export function FiltersShell({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`bfxshell${open ? " open" : ""}`}>
      <button type="button" className="btn ghost bfxtoggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Ic n="filter" s={15} />
        Filters{count > 0 ? ` (${count})` : ""}
      </button>
      {children}
    </div>
  );
}

/**
 * A box you can type into, with matching choices dropping down (a category or a city).
 * Picking a choice, or pressing Enter, applies it straight away. The other filters already chosen ride along as hidden fields.
 */
export function PickBox({
  id,
  name,
  label,
  placeholder,
  options,
  keep,
  icon,
  chevron,
  action = "/businesses",
}: {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  options: string[];
  keep: [string, string][];
  icon: string;
  chevron?: boolean;
  action?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className={`bfxin${chevron ? " bfxdd" : ""}`} action={action} role="search" aria-label={label}>
      {keep.map(([k, v], i) => (
        <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
      ))}
      <Ic n={icon} s={17} />
      <label className="sr" htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        list={`${id}-list`}
        placeholder={placeholder}
        autoComplete="off"
        onInput={(e) => {
          const v = (e.target as HTMLInputElement).value;
          if (options.includes(v)) ref.current?.requestSubmit();
        }}
      />
      {chevron && <Ic n="down" s={16} />}
      <datalist id={`${id}-list`}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </form>
  );
}
