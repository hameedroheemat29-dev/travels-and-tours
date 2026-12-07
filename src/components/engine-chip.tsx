"use client";

import { cn } from "@/lib/classes";

export type EngineState = "loading" | "ready" | "failed";

/**
 * Status pill for a WASM engine that boots in the background.
 *
 * When an engine fails it becomes a button, because the failure is usually a
 * dropped request for a multi-megabyte WASM payload rather than anything
 * permanent. A plain "failed" label would just be a dead end on a cold deploy.
 */
export default function EngineChip({
  label,
  state,
  onRetry,
}: {
  label: string;
  state: EngineState;
  onRetry?: () => void;
}) {
  const look = cn(
    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.5625rem] font-semibold uppercase tracking-[0.14em]",
    state === "ready" && "border-sage/30 bg-sage/10 text-sage",
    state === "loading" && "border-line bg-bone text-ink-mute",
    state === "failed" && "border-ember/25 bg-ember/5 text-ember",
  );
  const dot = (
    <span
      className={cn(
        "h-1.5 w-1.5 rounded-full",
        state === "ready" && "bg-sage",
        state === "loading" && "bg-brass animate-pulse",
        state === "failed" && "bg-ember",
      )}
    />
  );

  if (state === "failed" && onRetry) {
    return (
      <button
        type="button"
        onClick={onRetry}
        title={`${label} could not start. Click to try again.`}
        className={cn(look, "cursor-pointer transition hover:border-ember/50 hover:bg-ember/10")}
      >
        {dot}
        {label} failed — retry
      </button>
    );
  }

  return (
    <span className={look}>
      {dot}
      {label} {state}
    </span>
  );
}
