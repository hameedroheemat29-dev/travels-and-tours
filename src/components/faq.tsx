"use client";

import { useState } from "react";
import { faqs } from "@/lib/studio";
import { cn } from "@/lib/classes";

export default function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-line border-y border-line">
      {faqs.map((f, i) => {
        const isOpen = open === i;
        return (
          <div key={f.q}>
            <h3>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : i)}
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${i}`}
                className="focus-ring group flex w-full items-start justify-between gap-6 py-5 text-left"
              >
                <span className="flex gap-4">
                  <span className="mt-1 text-[0.625rem] font-semibold tabular-nums tracking-[0.14em] text-brass-deep">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className={cn("text-[0.9375rem] font-medium leading-snug transition-colors md:text-base", isOpen ? "text-ink" : "text-ink-soft group-hover:text-ink")}>
                    {f.q}
                  </span>
                </span>
                <span className={cn("relative mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-all duration-300", isOpen ? "rotate-45 border-brass bg-brass/10 text-brass-deep" : "border-line text-ink-mute")} aria-hidden="true">
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                    <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </span>
              </button>
            </h3>
            <div
              id={`faq-panel-${i}`}
              className={cn("grid transition-all duration-500 ease-out", isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
            >
              <div className="overflow-hidden">
                <p className="pb-6 pl-[2.6rem] pr-10 text-[0.875rem] leading-relaxed text-ink-mute">{f.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
