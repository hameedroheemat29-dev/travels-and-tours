"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/classes";
import type { FaceSnapshot } from "@/lib/vision";

export type OverlayKind = "passport" | "thirds" | "fullbody" | "none";

export type StageGuide = { headTop: number; chin: number; eye: number; radius: number };

type Props = {
  /** visible canvas that receives the composited frame */
  frameRef: React.RefObject<HTMLCanvasElement | null>;
  /**
   * Camera sink. The composited canvas is what the visitor sees, but the raw
   * MediaStream still needs a real <video> to decode into — renderFrame draws
   * *from* that element. Without it getUserMedia succeeds and the stage stays
   * blank forever.
   */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  aspect: number;
  label: string;
  sublabel?: string;
  overlay?: OverlayKind;
  guide?: StageGuide | null;
  flashKey?: number;
  face?: FaceSnapshot | null;
  className?: string;
  children?: React.ReactNode;
  qualityLabel?: string;
  /** camera state */
  status: string;
  error: string | null;
  hasFeed: boolean;
  onEnable: () => void | Promise<void>;
  statusChip?: { label: string; tone: "live" | "loading" | "off" };
  mirror?: boolean;
  idleHint?: string;
  /** the embedding page forbids camera access — offer the ways around it */
  blockedByFrame?: boolean;
  /** open the device camera app instead of getUserMedia */
  onSystemCamera?: () => void;
  onImport?: () => void;
  /**
   * Render the glass as the finished document rather than as a camera.
   *
   * The passport stage already composites the exact crop that will be printed,
   * so anything drawn *over* it is chrome describing a photograph the visitor
   * cannot see yet: corner marks implying a sensor bigger than the print, a
   * speed readout, an exposure chip. With this on, the stage shows what the
   * file will be — a print with a white margin and the gold guide — and the
   * chrome stays only where it is still doing a job (standby, countdown).
   */
  framed?: boolean;
  /**
   * Shown as a quiet chip on the glass when the browser could only give us a
   * small image. A nine-times enlargement is a real limitation of the device,
   * not a bug in the studio, and saying so beats letting someone wonder why
   * they look soft.
   */
  lowResHint?: boolean;
  /**
   * Backdrop strip rendered inside the viewfinder. A picker below the fold is
   * a picker people never find, and choosing the set is half of the portrait
   * sitting, so it belongs on the stage.
   */
  backdrops?: {
    items: { id: string; name: string; swatch: string }[];
    activeId: string;
    onPick: (id: string) => void;
  };
};

const SPEEDS = ["1/125", "1/160", "f 2.8", "ISO 200"];

export default function StudioStage({
  frameRef,
  videoRef,
  aspect,
  label,
  sublabel,
  overlay = "none",
  guide = null,
  flashKey = 0,
  face,
  className,
  children,
  qualityLabel = "LIVE",
  status,
  error,
  hasFeed,
  onEnable,
  statusChip,
  mirror = true,
  idleHint,
  blockedByFrame = false,
  onSystemCamera,
  onImport,
  backdrops,
  lowResHint,
  framed = false,
}: Props) {
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (flashKey > 0) {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 560);
      return () => clearTimeout(t);
    }
  }, [flashKey]);

  const requesting = status === "requesting";
  const denied = status === "denied";

  return (
    <div className={cn("relative", className)}>
      <div
        className={cn(
          "relative mx-auto overflow-hidden rounded-[20px] shadow-lift",
          framed ? "border border-line bg-paper p-2" : "border border-line/80 bg-ink",
        )}
        style={{
          aspectRatio: `${aspect}`,
          /*
           * A 35×45mm document is a portrait. Width alone left it tall and
           * narrow: on a laptop the stage filled barely 380px across and ran
           * off the fold, so the face was small while there was empty room
           * either side. Deriving the width cap from a viewport height cap
           * makes the frame as large as the screen allows and still whole —
           * a block element will not shrink to its aspect ratio on its own, so
           * the cap has to be written as a width.
           */
          width: "100%",
          /*
           * As large as the viewport allows, in both directions.
           *
           * The frame carries head, neck and shoulders now, so it wants height
           * — a short stage puts the shoulders below the fold of the
           * viewfinder even though they are in the file. 94svh with an
           * 1100px ceiling takes the full column on a laptop and does not
           * overflow on a short window; the width follows from the aspect
           * ratio, so it grows in both directions at once.
           */
          maxWidth: `calc(min(94svh, 1100px) * ${aspect})`,
        }}
      >
        {/*
          The camera's decoded output. Hidden from sight but not display:none —
          several engines refuse to paint a display:none video into a canvas.
        */}
        {videoRef && (
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            aria-hidden="true"
            tabIndex={-1}
            className="pointer-events-none absolute h-px w-px opacity-0"
          />
        )}

        {/* live composited frame */}
        <canvas
          ref={frameRef}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-700",
            mirror && "-scale-x-100",
            hasFeed ? "opacity-100" : "opacity-0",
          )}
          aria-label="Studio preview"
        />

        {/* idle state */}
        {!hasFeed && (
          <div
            className={cn(
              "absolute inset-0 flex flex-col items-center justify-center gap-5 p-8 text-center",
              // The print mat is paper: bone-on-ink copy disappears on it.
              framed && "bg-bone",
            )}
          >
            <div className="relative">
              {!denied && (
                <span
                  className={cn("absolute inset-0 animate-pulse-ring rounded-full", "bg-bone/10")}
                  aria-hidden="true"
                />
              )}
              <span
                className={cn(
                  "relative grid h-16 w-16 place-items-center rounded-full border backdrop-blur",
                  "border-bone/25 bg-ink/40 text-bone",
                )}
              >
                {denied ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m4 4 16 16M4 8.5h2.6L8.2 6h7.6l1.6 2.5H20v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Z" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M4 8.5h2.6L8.2 6h7.6l1.6 2.5H20v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                    <circle cx="12" cy="13" r="3.4" stroke="currentColor" strokeWidth="1.3" />
                  </svg>
                )}
              </span>
            </div>
            <div className="max-w-[24rem]">
              <p className={cn("font-display text-[1.35rem] leading-tight", framed ? "text-ink" : "text-bone")}>
                {blockedByFrame
                  ? "The camera is blocked here"
                  : denied
                    ? "Camera access is off"
                    : requesting
                      ? "Opening the lens"
                      : "The lens is closed"}
              </p>
              <p className={cn("mt-2 text-[0.8125rem] leading-relaxed", framed ? "text-ink-mute" : "text-bone/70")}>
                {error ??
                  (requesting
                    ? "Spotlights on. This takes a second."
                    : "Allow camera access to step in. Nothing is recorded, stored on a server, or uploaded.")}
              </p>
              {denied && !blockedByFrame && (
                <p className={cn("mt-3 rounded-xl border px-3 py-2 text-left text-[0.6875rem] leading-relaxed", framed ? "border-line bg-paper text-ink-mute" : "border-bone/15 bg-bone/5 text-bone/70")}>
                  Tip: click the camera or lock icon in your address bar → set Camera to “Allow” → reload this page.
                </p>
              )}
              {blockedByFrame && (
                <div className={cn("mt-3 space-y-2 rounded-xl border px-3 py-2.5 text-left", framed ? "border-line bg-paper" : "border-bone/15 bg-bone/5")}>
                  <p className={cn("text-[0.6875rem] leading-relaxed", framed ? "text-ink-mute" : "text-bone/70")}>
                    This page is running inside an embedded preview that doesn&apos;t pass camera
                    permission through. Opening it in its own tab fixes that. In the meantime both of
                    these work right here:
                  </p>
                  <ul className={cn("space-y-1 text-[0.6875rem] leading-relaxed", framed ? "text-ink-mute" : "text-bone/62")}>
                    <li>· <span className={framed ? "text-ink" : "text-bone/85"}>Use an existing photo</span> — any JPG or PNG from this device.</li>
                    <li>· <span className={framed ? "text-ink" : "text-bone/85"}>Open the camera app</span> — it hands the shot straight back to the studio.</li>
                  </ul>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void onEnable()}
              disabled={requesting}
              className={cn(
                "focus-ring group inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[0.8125rem] font-semibold transition-colors disabled:opacity-60",
                framed ? "bg-ink text-bone hover:bg-ink-soft" : "bg-bone text-ink hover:bg-paper",
              )}
            >
              {requesting ? "Requesting…" : blockedByFrame ? "Try the lens anyway" : denied ? "Try again" : "Turn the camera on"}
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" className="transition-transform group-hover:translate-x-0.5">
                <path d="M2 7h9M7.5 3 11.5 7l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {blockedByFrame && (onSystemCamera || onImport) && (
              <div className="flex flex-wrap justify-center gap-2">
                {onSystemCamera && (
                  <button
                    type="button"
                    onClick={onSystemCamera}
                    className={cn(
                      "focus-ring inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-[0.75rem] font-semibold backdrop-blur transition-colors",
                      framed ? "border-line bg-paper text-ink hover:border-brass" : "border-bone/30 bg-bone/10 text-bone hover:bg-bone/20",
                    )}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M4 8.5h2.6L8.2 6h7.6l1.6 2.5H20v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                      <circle cx="12" cy="13" r="3.2" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                    Open the camera app
                  </button>
                )}
                {onImport && (
                  <button
                    type="button"
                    onClick={onImport}
                    className="focus-ring inline-flex items-center gap-2 rounded-full border border-bone/30 bg-bone/10 px-4 py-2.5 text-[0.75rem] font-semibold text-bone backdrop-blur transition-colors hover:bg-bone/20"
                  >
                    Use an existing photo
                  </button>
                )}
              </div>
            )}

            <p className="text-[0.625rem] uppercase tracking-[0.18em] text-bone/55">
              {blockedByFrame ? "or open this page in its own tab" : idleHint ?? "or import a photo from your device"}
            </p>
          </div>
        )}

        {/* primary guide — drawn unmirrored so the geometry is exact */}
        {hasFeed && overlay === "passport" && guide && (
          <svg
            key={guide.eye + ":" + guide.headTop}
            className={cn("pointer-events-none absolute inset-0 h-full w-full", mirror && "-scale-x-100")}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`eye-${label.replace(/\s|·/g, "")}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#d8b47c" stopOpacity="0" />
                <stop offset="0.18" stopColor="#d8b47c" stopOpacity="0.85" />
                <stop offset="0.82" stopColor="#d8b47c" stopOpacity="0.85" />
                <stop offset="1" stopColor="#d8b47c" stopOpacity="0" />
              </linearGradient>
            </defs>
            <rect x="0" y={guide.headTop * 100} width="100" height={(guide.chin - guide.headTop) * 100} fill="#d8b47c" fillOpacity={framed ? 0.025 : 0.045} />
            <ellipse
              cx="50"
              cy={((guide.headTop + guide.chin) / 2) * 100}
              rx={guide.radius * 100}
              ry={((guide.chin - guide.headTop) / 2) * 100}
              fill="none"
              stroke="#d8b47c"
              strokeOpacity={framed ? 0.45 : 0.75}
              strokeWidth="1.2"
              strokeDasharray="6 6"
              vectorEffect="non-scaling-stroke"
            />
            <line x1="0" y1={guide.eye * 100} x2="100" y2={guide.eye * 100} stroke={`url(#eye-${label.replace(/\s|·/g, "")})`} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <line x1="36" y1={guide.chin * 100} x2="64" y2={guide.chin * 100} stroke="#d8b47c" strokeOpacity={framed ? 0.4 : 0.55} strokeWidth="1.2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
            {/*
              The centre plumb line was drawn in bone — a light hairline that
              reads on a dark sensor and vanishes on a white print. On the
              framed stage it borrows the brass of the guide instead.
            */}
            <line x1="50" y1="0" x2="50" y2="100" stroke={framed ? "#d8b47c" : "#f7f2ea"} strokeOpacity={framed ? 0.22 : 0.16} strokeWidth="1" strokeDasharray="3 7" vectorEffect="non-scaling-stroke" />
            {!framed && (
            <text x="50" y={guide.eye * 100 - 1.4} textAnchor="middle" fill="#d8b47c" fillOpacity="0.9" fontSize="2.2" fontFamily="ui-sans-serif, system-ui" letterSpacing="0.4">
              EYE LINE
            </text>
            )}
          </svg>
        )}

        {/*
          Full-body guide. The passport overlay measures a head against a
          centimetre grid; this one does the opposite job — it shows you the
          whole body, so you can see whether your feet are actually in the
          photograph before you take it.
        */}
        {hasFeed && overlay === "fullbody" && guide && (
          <svg
            className={cn("pointer-events-none absolute inset-0 h-full w-full", mirror && "-scale-x-100")}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {/* crown + feet bands, so framing is obvious at a glance */}
            <rect x="0" y="0" width="100" height={guide.headTop * 100} fill="#d8b47c" fillOpacity="0.05" />
            <rect x="0" y={guide.chin * 100} width="100" height="100" fill="#0f0c0a" fillOpacity="0.03" />

            <line x1="0" y1={guide.headTop * 100} x2="100" y2={guide.headTop * 100}
              stroke="#d8b47c" strokeOpacity="0.55" strokeWidth="1" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1={guide.chin * 100} x2="100" y2={guide.chin * 100}
              stroke="#f7f2ea" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="2 8" vectorEffect="non-scaling-stroke" />

            {/* centre plumb line — pose against it */}
            <line x1="50" y1="0" x2="50" y2="100" stroke="#f7f2ea" strokeOpacity="0.13" strokeWidth="1" strokeDasharray="3 9" vectorEffect="non-scaling-stroke" />

            {/* head circle at the crown band */}
            <ellipse cx="50" cy={((guide.headTop + guide.chin) / 2) * 100}
              rx={guide.radius * 100} ry={((guide.chin - guide.headTop) / 2) * 100}
              fill="none" stroke="#d8b47c" strokeOpacity="0.6" strokeWidth="1.1"
              strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />

            <text x="2" y={guide.headTop * 100 - 1.2} fill="#d8b47c" fillOpacity="0.8" fontSize="2" fontFamily="ui-sans-serif, system-ui" letterSpacing="0.4">HEAD</text>
            <text x="2" y="97.5" fill="#f7f2ea" fillOpacity="0.45" fontSize="2" fontFamily="ui-sans-serif, system-ui" letterSpacing="0.4">FEET</text>
          </svg>
        )}

        {hasFeed && overlay === "thirds" && (
          <svg className={cn("pointer-events-none absolute inset-0 h-full w-full", mirror && "-scale-x-100")} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[33.333, 66.666].map((p) => (
              <line key={`v${p}`} x1={p} y1="0" x2={p} y2="100" stroke="#f7f2ea" strokeOpacity="0.16" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            {[33.333, 66.666].map((p) => (
              <line key={`h${p}`} x1="0" y1={p} x2="100" y2={p} stroke="#f7f2ea" strokeOpacity="0.16" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        )}

        {/* detected face box */}
        {hasFeed && face?.face && (
          <div
            className="pointer-events-none absolute rounded-[46%] border border-brass-light/55 transition-[left,top,width,height] duration-150 ease-out"
            style={{
              left: `${(1 - face.face.cx - face.face.w / 2) * 100}%`,
              top: `${face.face.headTop * 100}%`,
              width: `${face.face.w * 100}%`,
              height: `${face.face.h * 100}%`,
            }}
            aria-hidden="true"
          />
        )}

        {/* viewfinder chrome */}
        <div className="pointer-events-none absolute inset-0">
          {!framed && (
          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3.5 text-bone">
            <div className="flex items-center gap-2 rounded-full bg-ink/45 px-2.5 py-1.5 backdrop-blur-sm">
              <span className={cn("h-1.5 w-1.5 rounded-full", hasFeed ? "bg-[#e8705a]" : "bg-bone/40")} />
              <span className="text-[0.5625rem] font-semibold uppercase tracking-[0.18em]">{hasFeed ? "Live" : "Standby"}</span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {statusChip && hasFeed && (
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1.5 text-[0.5625rem] font-semibold uppercase tracking-[0.14em] backdrop-blur-sm",
                    statusChip.tone === "live" && "bg-sage/75 text-bone",
                    statusChip.tone === "loading" && "bg-ink/50 text-bone/70",
                    statusChip.tone === "off" && "bg-ink/50 text-bone/62",
                  )}
                >
                  {statusChip.label}
                </span>
              )}
              <span className="rounded-full bg-ink/45 px-2.5 py-1.5 text-[0.5625rem] font-semibold uppercase tracking-[0.18em] backdrop-blur-sm">
                {label}
              </span>
            </div>
          </div>
          )}

          {!framed && (
          <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2 text-bone/65">
            <span className="text-[0.5625rem] font-medium uppercase tracking-[0.2em]">{sublabel}</span>
            <span className="flex items-center gap-2.5 text-[0.5625rem] font-medium uppercase tracking-[0.16em]">
              {SPEEDS.map((s) => (
                <span key={s} className="hidden sm:inline">{s}</span>
              ))}
              <span className="rounded bg-ink/40 px-1.5 py-0.5 backdrop-blur-sm">{qualityLabel}</span>
              {lowResHint && hasFeed && (
                <span
                  className="rounded bg-ink/40 px-1.5 py-0.5 backdrop-blur-sm"
                  title="This camera only gave the browser a small image, so the studio is enlarging it."
                >
                  720p source
                </span>
              )}
            </span>
          </div>
          )}

          {/* Corner marks read as a sensor gate — a crop smaller than the lens.
              On the print they would suggest the file is trimmed. */}
          {!framed && ["left-2.5 top-2.5 border-l border-t", "right-2.5 top-2.5 border-r border-t", "left-2.5 bottom-2.5 border-l border-b", "right-2.5 bottom-2.5 border-r border-b"].map((c) => (
            <span key={c} className={cn("absolute h-3.5 w-3.5 border-bone/25", c)} aria-hidden="true" />
          ))}
        </div>

        {/* in-stage backdrop strip — the set is part of the sitting, so it
            lives on the glass rather than three scrolls below it. A scrim
            keeps it readable over a white sweep. */}
        {backdrops && backdrops.items.length > 0 && (
          <div className="absolute inset-x-0 bottom-0 p-3">
            <div className="flex items-end gap-2">
              <span className="shrink-0 rounded-full bg-ink/70 px-2.5 py-1.5 text-[0.5625rem] font-semibold uppercase tracking-[0.14em] text-bone backdrop-blur-sm">
                Set
              </span>
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {backdrops.items.map((b) => {
                  const on = b.id === backdrops.activeId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => backdrops.onPick(b.id)}
                      aria-pressed={on}
                      title={b.name}
                      className={cn(
                        // Passport papers are white and ivory: a bone ring on a
                        // white sweep disappears. Ink keeps every chip legible,
                        // and a dark halo separates them from the wall.
                        "focus-ring relative h-9 w-9 shrink-0 overflow-hidden rounded-full border shadow-[0_0_0_1.5px_rgba(23,19,16,0.35)] transition-transform",
                        on ? "scale-110 border-ink ring-2 ring-brass" : "border-ink/30 hover:border-ink/60",
                      )}
                    >
                      <span className="absolute inset-0" style={{ background: b.swatch }} aria-hidden="true" />
                      <span className="sr-only">{b.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {flash && <div className="pointer-events-none absolute inset-0 bg-white animate-flash" aria-hidden="true" />}
      </div>

      {children}
    </div>
  );
}
