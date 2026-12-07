"use client";

import { useEffect, useState } from "react";
import { ada } from "@/lib/voice";
import { passportCues } from "@/lib/cues";
import { cn } from "@/lib/classes";

/**
 * A small, honest demonstration of the studio director.
 * One tap speaks a real cue from the passport script.
 */
export default function AdaDemo({ className }: { className?: string }) {
  const [state, setState] = useState<"idle" | "speaking">("idle");
  const [cueIndex, setCueIndex] = useState(3);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const v = ada();
    v.init();
    setSupported(v.supported());
  }, []);

  const speak = async () => {
    const v = ada();
    v.init();
    if (!v.supported()) {
      setSupported(false);
      return;
    }
    v.setEnabled(true);
    setState("speaking");
    const cue = passportCues[cueIndex];
    await v.speak(cue.line);
    setState("idle");
    setCueIndex((i) => (i + 1) % passportCues.length);
  };

  return (
    <div className={cn("relative overflow-hidden rounded-2xl border border-bone/15 bg-ink/55 p-4 backdrop-blur-md", className)}>
      <div className="flex items-center gap-3">
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-bone/10 text-bone">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3.5v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="12" cy="12" r="4.4" stroke="currentColor" strokeWidth="1.4" />
            <path d="M6 20.5c1.4-2.4 3.4-3.6 6-3.6s4.6 1.2 6 3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          {state === "speaking" && (
            <span className="absolute inset-0 animate-pulse-ring rounded-full" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[0.75rem] font-semibold text-bone">Ada</p>
            <span className="text-[0.5rem] font-semibold uppercase tracking-[0.16em] text-bone/62">
              {state === "speaking" ? "Speaking" : "Studio director"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[0.75rem] text-bone/70" aria-live="polite">
            {state === "speaking" ? "“" + passportCues[cueIndex].line.slice(0, 58) + "…”" : "Want to hear how she coaches?"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void speak()}
          disabled={state === "speaking"}
          className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-full bg-bone px-3 py-2 text-[0.6875rem] font-semibold text-ink transition-colors hover:bg-paper disabled:opacity-60"
        >
          {state === "speaking" ? (
            <span className="flex h-3 items-end gap-[2px]" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i} className="w-[2px] rounded-full bg-current" style={{ height: 12, animation: `lm-voice ${0.7 + i * 0.15}s ease-in-out infinite`, transformOrigin: "center" }} />
              ))}
            </span>
          ) : (
            <svg width="9" height="9" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M4 2.5 11 7l-7 4.5v-9Z" /></svg>
          )}
          {state === "speaking" ? "Playing" : "Hear her"}
        </button>
      </div>
      {!supported && (
        <p className="mt-2 text-[0.625rem] text-bone/62">
          This browser has no speech engine — the live studio still shows every cue as a caption.
        </p>
      )}
    </div>
  );
}
