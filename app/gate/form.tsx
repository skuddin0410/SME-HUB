"use client";
import { useActionState } from "react";
import { enterCode, type GateState } from "./actions";

export function GateForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<GateState, FormData>(enterCode, {});
  return (
    <form action={action} className="mt-5 text-left">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="code" className="mb-1.5 block text-[0.8125rem] font-semibold text-zinc-900">Access code</label>
      <input
        id="code"
        name="code"
        type="password"
        autoComplete="off"
        autoFocus
        required
        placeholder="Enter the code"
        aria-invalid={state.error ? true : undefined}
        aria-describedby={state.error ? "code-error" : undefined}
        className={`w-full rounded-md border px-3 py-2.5 text-[0.9375rem] tracking-[0.15em] outline-none focus:ring-2 focus:ring-blue-600/30 ${state.error ? "border-red-600" : "border-zinc-300 focus:border-blue-600"}`}
      />
      {state.error && <p id="code-error" role="alert" className="mt-1.5 text-[0.8125rem] text-red-700">{state.error}</p>}
      <button type="submit" disabled={pending} className="mt-3.5 w-full rounded-md bg-zinc-900 py-3 text-[0.9375rem] font-semibold text-white hover:bg-black disabled:opacity-60">
        {pending ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}
