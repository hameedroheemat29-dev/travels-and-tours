"use client";

import { cn } from "@/lib/classes";
import type { Checklist, Check } from "@/lib/checklist";

const icon = {
  pass: (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="m2.5 6.2 2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  warn: (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M6 2.4v4.2M6 9.2v.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  fail: (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="m3 3 6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  idle: (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <circle cx="6" cy="6" r="3.4" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 1.5" />
    </svg>
  ),
};

const tone = {
  pass: "border-sage/30 bg-sage/10 text-sage",
  warn: "border-brass/35 bg-brass/10 text-brass-deep",
  fail: "border-ember/30 bg-ember/10 text-ember",
  idle: "border-line bg-bone text-ink-mute",
};

export function CheckRow({ c, compact }: { c: Check; compact?: boolean }) {
  return (
    <li className={cn("flex items-start gap-2.5 rounded-xl border px-3 py-2.5", compact ? "bg-transparent border-transparent px-1 py-1.5" : tone[c.state])}>
      <span
        className={cn(
          "mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border",
          compact ? tone[c.state] : "border-current/30 bg-white/40",
        )}
        aria-hidden="true"
      >
        {icon[c.state]}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <p className="text-[0.8125rem] font-semibold leading-tight text-ink">{c.label}</p>
          <p className="text-[0.6875rem] tabular-nums text-ink-mute">{c.value}</p>
        </div>
        {(c.state === "fail" || c.state === "warn") && (
          <p className="mt-1 text-[0.75rem] leading-snug text-ink-mute">{c.fix}</p>
        )}
      </div>
    </li>
  );
}

export default function ChecklistPanel({
  checklist,
  className,
  title = "Live compliance",
}: {
  checklist: Checklist;
  className?: string;
  title?: string;
}) {
  const { checks, score, ready, blocking } = checklist;
  const passing = checks.filter((c) => c.state === "pass").length;
  const total = checks.filter((c) => c.state !== "idle").length;

  return (
    <div className={cn("rounded-2xl border border-line bg-paper p-4 shadow-soft", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[0.8125rem] font-semibold tracking-[-0.01em]">{title}</h3>
          <p className="mt-0.5 text-[0.6875rem] text-ink-mute">
            {total ? `${passing} of ${total} measurements passing` : "Waiting for the lens"}
          </p>
        </div>
        <div className="text-right">
          <p
            className={cn(
              "font-display text-[1.65rem] leading-none tabular-nums",
              ready ? "text-sage" : score >= 70 ? "text-brass-deep" : "text-ink",
            )}
          >
            {score}
            <span className="ml-0.5 text-[0.75rem] font-sans text-ink-mute">/100</span>
          </p>
          <p
            className={cn(
              "mt-1 text-[0.5625rem] font-semibold uppercase tracking-[0.16em]",
              ready ? "text-sage" : "text-ink-mute",
            )}
          >
            {ready ? "Ready" : "Adjust"}
          </p>
        </div>
      </div>

      <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-line/70" aria-hidden="true">
        <div
          className={cn("h-full rounded-full transition-all duration-500", ready ? "bg-sage" : "bg-brass")}
          style={{ width: `${score}%` }}
        />
      </div>

      <ul className="mt-3 space-y-1.5">
        {checks.map((c) => (
          <CheckRow key={c.id} c={c} compact />
        ))}
      </ul>

      {blocking.length > 0 && (
        <p className="mt-3 rounded-lg bg-ember/[0.06] px-3 py-2 text-[0.75rem] leading-snug text-ember">
          The shutter is locked until the red items pass. {blocking[0].fix}
        </p>
      )}
    </div>
  );
}
