"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { downloadSingle, downloadPrintSheet, sheetCapacity } from "@/lib/print";
import { useToast } from "@/lib/use-toast";
import { backdrops, backdropsById } from "@/lib/backdrops";
import { cn } from "@/lib/classes";
import { evaluateChecklist } from "@/lib/checklist";
import { PostureVoice } from "@/lib/posture-voice";
import { defaultFraming, renderFrame, type Framing } from "@/lib/composite";
import { analyseFrame, FaceTracker, Masker, chromaKeyMask, type FaceSnapshot, type LumaStats } from "@/lib/vision";
import { passportSpecs, bgSwatch } from "@/lib/studio";
import { useCamera } from "@/lib/use-camera";
import { ada } from "@/lib/voice";
import { saveCapture } from "@/lib/print";
import { passportCues, passportImportCues } from "@/lib/cues";
import { backdropCss } from "@/lib/paint";
import StudioStage, { type StageGuide } from "./studio-stage";
import AdaCoach from "./ada-coach";
import EngineChip from "./engine-chip";
import ChecklistPanel from "./checklist-panel";

const PREVIEW_WIDTH = 760;

export default function PassportStudio() {
  const camera = useCamera();
  const [specId, setSpecId] = useState("ng");
  const [backdropId, setBackdropId] = useState("pure-white");
  const [framing, setFraming] = useState<Framing>({ ...defaultFraming, headFraction: 0.59 });
  const [face, setFace] = useState<FaceSnapshot | null>(null);
  const [luma, setLuma] = useState<LumaStats | null>(null);
  const [showBg, setShowBg] = useState<"clean" | "raw">("clean");
  const [flashKey, setFlashKey] = useState(0);
  const [captured, setCaptured] = useState<{ dataUrl: string; at: number } | null>(null);
  const [uploaded, setUploaded] = useState<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(false);
  const { message: toast, show: setToast, clear: clearToast } = useToast();
  const [engine, setEngine] = useState<{ fd: "loading" | "ready" | "failed"; mask: "loading" | "ready" | "failed" }>({
    fd: "loading",
    mask: "loading",
  });
  const [mirror, setMirror] = useState(true);

  const trackerRef = useRef<FaceTracker | null>(null);
  const postureVoice = useRef<PostureVoice | null>(null);
  if (!postureVoice.current) postureVoice.current = new PostureVoice();
  const maskerRef = useRef<Masker | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const analyseAt = useRef(0);
  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const snapRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const faceRef = useRef<FaceSnapshot | null>(null);
  const fallbackMaskRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackAt = useRef(0);

  const spec = useMemo(() => passportSpecs.find((s) => s.id === specId) ?? passportSpecs[0], [specId]);
  const backdrop = backdropsById[backdropId] ?? backdrops[0];
  const aspect = spec.widthMM / spec.heightMM;
  const hasFeed = camera.status === "live" || !!uploaded;

  useEffect(() => {
    faceRef.current = face;
  }, [face]);

  const backdropCompliant = useMemo(() => {
    // A creative paper (Studio Red) is never compliant, whatever any spec says.
    if (backdrop.creative) return false;
    if (backdrop.kind !== "solid") return false;
    const marked = backdrop.safeFor?.includes(spec.id) ?? false;
    if (!marked && spec.background === "offwhite" && backdrop.base.toLowerCase() === "#ffffff") return true;
    return marked;
  }, [backdrop, spec]);

  /* ---------------- engine boot ---------------- */
  const bootEngines = useCallback((only?: "fd" | "mask") => {
    if (only !== "mask") {
      const tracker = trackerRef.current ?? new FaceTracker();
      trackerRef.current = tracker;
      setEngine((e) => ({ ...e, fd: "loading" }));
      tracker.init().then(() => setEngine((e) => ({ ...e, fd: tracker.ready ? "ready" : "failed" })));
    }
    if (only !== "fd") {
      const masker = maskerRef.current ?? new Masker();
      maskerRef.current = masker;
      setEngine((e) => ({ ...e, mask: "loading" }));
      masker.init().then(() => setEngine((e) => ({ ...e, mask: masker.ready ? "ready" : "failed" })));
    }
  }, []);

  useEffect(() => {
    bootEngines();
    return () => {
      trackerRef.current?.close();
      maskerRef.current?.close();
    };
  }, [bootEngines]);

  /**
   * The mask that should cut this frame out.
   *
   * Preview and capture MUST agree here. They did not: the preview fell back
   * to a local chroma key when the segmentation model wasn't ready, while the
   * capture passed a bare `null` — and renderFrame treats a missing mask as
   * "model still warming up", painting the raw room at 55% over the backdrop.
   * That is precisely the grey room behind a white passport: the shutter
   * produced a different picture from the one on the glass.
   *
   * A passport photograph with the room in it is not a passport photograph,
   * so capture now goes through the same fallback instead of trusting a
   * model that may not have finished loading.
   */
  const resolveMask = useCallback(
    (source: HTMLCanvasElement | HTMLVideoElement): HTMLCanvasElement | null => {
      const seg = maskerRef.current?.ready ? maskerRef.current.mask : null;
      if (seg) return seg;
      const m = chromaKeyMask(source);
      if (m) fallbackMaskRef.current = m;
      return m;
    },
    [],
  );

  /* ---------------- live render loop ---------------- */
  const draw = useCallback(async () => {
    const video = camera.videoRef.current;
    const out = previewRef.current;
    if (!out) return;
    const source = uploaded ?? video;
    if (!source) return;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;

    const snap = await trackerRef.current?.tick(source);
    if (snap) setFace(snap);
    await maskerRef.current?.tick(source);

    // Local chroma key when the model hasn't loaded yet, so the studio still
    // replaces the real room behind the subject. Recomputed at most every
    // 700ms — a per-frame key is far too expensive at 30fps.
    let mask = maskerRef.current?.ready ? maskerRef.current.mask : null;
    if (!mask && source) {
      const now = performance.now();
      if (now - fallbackAt.current > 700) {
        fallbackAt.current = now;
        mask = resolveMask(source);
      } else {
        mask = fallbackMaskRef.current;
      }
    }
    const faceBox = trackerRef.current?.ready ? (snap?.face ?? faceRef.current?.face ?? null) : null;

    const W = PREVIEW_WIDTH;
    const H = Math.round(W / aspect);
    if (out.width !== W || out.height !== H) {
      out.width = W;
      out.height = H;
    }
    const ctx = out.getContext("2d");
    if (ctx) {
      renderFrame({
        ctx,
        w: W,
        h: H,
        video: source,
        backdrop,
        mask,
        face: faceBox,
        framing,
        showRaw: showBg === "raw",
        // Display-only. The capture below renders with no grade, because a
        // passport photograph that has been brightened is no longer a
        // passport photograph.
        grade: "camera",
        // Flat, vignette-free backdrop: the authority measures this colour.
        plain: true,
      });
    }

    const now = performance.now();
    if (now - analyseAt.current > 640) {
      analyseAt.current = now;
      const a = analyseFrame(out, faceBox, mask);
      setLuma(a.luma);
    }
  }, [aspect, backdrop, camera.videoRef, framing, resolveMask, showBg, uploaded]);

  useEffect(() => {
    if (!hasFeed) return;
    let mounted = true;
    const loop = () => {
      if (!mounted) return;
      void draw();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      mounted = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [draw, hasFeed]);

  /* ---------------- checks ---------------- */
  const checklist = useMemo(
    () =>
      evaluateChecklist(spec, face, luma, {
        backdropIsCompliant: backdropCompliant || showBg === "raw",
        detectorReady: engine.fd === "ready",
      }),
    [spec, face, luma, backdropCompliant, showBg, engine.fd],
  );

  /*
   * Ada speaks when the posture actually changes — a check tipping into fail is
   * the moment her instruction is useful. A timer can't know that; the
   * checklist can. Muted visitors get silence, and the effect is cheap enough
   * to sit on the same cadence as the face snapshot updates.
   */
  useEffect(() => {
    if (!hasFeed) {
      postureVoice.current?.reset();
      return;
    }
    /*
     * Posture coaching only applies to a person in front of the lens. On an
     * import the "fix" lines are unfollowable — telling someone to lift their
     * chin at a photograph — so she stays quiet and the checklist does the
     * talking instead.
     */
    postureVoice.current?.observe(checklist.checks, { active: hasFeed && !uploaded });
  }, [hasFeed, checklist, uploaded]);

  const statusLine = useMemo(() => {
    if (!hasFeed) return "";
    const bad = checklist.checks.filter((c) => c.state === "fail");
    if (bad.length) return bad[0].fix;
    if (checklist.ready) return "You're ready. The frame is compliant — tap the shutter now.";
    return "Almost there. Everything is inside range — read the checklist for the last detail.";
  }, [hasFeed, checklist]);

  /* ---------------- capture at print resolution ---------------- */
  const capture = useCallback(async () => {
    /*
     * Studio Red is a deliberate choice, not an error.
     *
     * The checklist already drops its score for a non-compliant paper and
     * says so in the panel; blocking the shutter as well made the red
     * background impossible to shoot at all. The owner asked for red, so red
     * takes a photograph. The advisory stays on screen and the export carries
     * the same warning, because shipping a file quietly labelled "passport"
     * with a red ground would be the dishonest version of this.
     */
    if (!checklist.ready && !backdrop.creative) {
      setToast("The shutter is locked — fix the red items in the checklist first.");
      void ada().speak("Not yet. Look at the red line in your checklist and fix that first.");
      return;
    }
    const source = uploaded ?? camera.videoRef.current;
    if (!source) return;
    setFlashKey((k) => k + 1);
    setBusy(true);
    try {
      const longEdge = 1100;
      const W = Math.round(longEdge * aspect) > longEdge ? longEdge : Math.round((spec.widthMM / spec.heightMM) * longEdge);
      const H = Math.round(W / aspect);
      const hi = document.createElement("canvas");
      hi.width = Math.max(W, 420);
      hi.height = Math.max(H, 420);
      const ctx = hi.getContext("2d");
      if (ctx) {
        renderFrame({
          ctx,
          w: hi.width,
          h: hi.height,
          video: source,
          backdrop,
          // Same mask as the preview — never a bare null, or the room comes
          // back over the white.
          mask: resolveMask(source),
          face: face?.face ?? null,
          framing,
          plain: true,
        });
      }
      const dataUrl = hi.toDataURL("image/jpeg", 0.95);
      frameRef.current = hi;
      setCaptured({ dataUrl, at: Date.now() });

      const thumb = document.createElement("canvas");
      thumb.width = 240;
      thumb.height = Math.round(240 / aspect);
      thumb.getContext("2d")?.drawImage(hi, 0, 0, thumb.width, thumb.height);
      void saveCapture({
        id: `p-${Date.now()}`,
        mode: "passport",
        label: `${spec.country} ${spec.document}`,
        dataUrl: thumb.toDataURL("image/jpeg", 0.8),
        createdAt: Date.now(),
        meta: {
          country: spec.country,
          size: `${spec.widthMM}×${spec.heightMM} mm`,
          score: checklist.score,
          backdrop: backdrop.name,
        },
      });

      const v = ada();
      if (v.enabled) {
        await v.speak(
          backdrop.creative
            ? "Captured on the red. That's a strong colour portrait — remember no passport office will take this ground, so keep it for a portrait, not a document."
            : checklist.score >= 95
              ? "Captured. That frame is excellent. Your export options are below."
              : "Captured. Review the frame, then export when you're happy.",
        );
      }
    } finally {
      setBusy(false);
    }
  }, [aspect, backdrop, camera.videoRef, checklist, face, framing, resolveMask, spec, uploaded]);

  /* ---------------- import ---------------- */
  const onImport = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setToast("That file isn't an image. Try a JPG or PNG.");
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    // A decode that never resolves would leave the button dead with no
      // explanation. Cap it and treat silence as a failure.
      const ok = await new Promise<boolean>((resolve) => {
        const done = (v: boolean) => {
          clearTimeout(timer);
          resolve(v);
        };
        const timer = setTimeout(() => done(false), 12000);
        img.onload = () => done(true);
        img.onerror = () => done(false);
        img.src = url;
      });
    if (!ok) {
      setToast("That image could not be read.");
      URL.revokeObjectURL(url);
      return;
    }
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    setUploaded(c);
    setFace(null);
    setCaptured(null);
    setToast("Working from your photo now. Seat your head on the grid with zoom and nudge — the camera is not being used.");
    void ada().speak("Got it. I'll work from your photograph rather than the camera. Use the zoom and nudge to seat your head on the gold grid.");
  }, []);

  /* ---------------- exports ---------------- */
  const exportFrame = useCallback(
    (variant: "print" | "portal" | "native") => {
      const hi = frameRef.current;
      if (!hi) {
        setToast("Take a photograph first — exports use your captured frame.");
        return;
      }
      const dims =
        variant === "portal"
          ? { w: 600, h: Math.round((600 * spec.heightMM) / spec.widthMM), dpi: 300 }
          : variant === "native"
            ? { w: spec.pxW, h: spec.pxH, dpi: spec.dpi }
            : { w: Math.round((spec.widthMM / 25.4) * 600), h: Math.round((spec.heightMM / 25.4) * 600), dpi: 600 };
      downloadSingle(hi, `lumen-${spec.id}-${spec.document.toLowerCase().replace(/\s/g, "-")}-${variant}.jpg`, {
        widthPx: dims.w,
        heightPx: dims.h,
        dpi: dims.dpi,
        artist: "Lumen Portrait Studio, Lagos",
        description: `${spec.country} ${spec.document} photograph — ${spec.widthMM}×${spec.heightMM} mm`,
      });
      setToast(`Exported ${dims.w} × ${dims.h} px at ${dims.dpi} dpi.`);
    },
    [spec],
  );

  const exportSheet = useCallback(
    (copies: number) => {
      const hi = frameRef.current;
      if (!hi) {
        setToast("Take a photograph first — the print sheet uses your captured frame.");
        return;
      }
      downloadPrintSheet(hi, { w: spec.widthMM, h: spec.heightMM }, copies, `${spec.country} ${spec.document} · ${spec.widthMM}×${spec.heightMM} mm`);
      setToast(`Print sheet ready — ${copies} copies at true size on 4×6 in.`);
    },
    [spec],
  );

  // A live sitting and an imported file are different sessions. Using the
  // posture script for an import is how Ada ended up telling someone to stand
  // an arm's length from a camera when they were holding a photograph.
  /*
   * Only authority-safe papers belong in a passport picker: white, off-white,
   * light grey, cream. A red or a studio drape here would produce a
   * photograph that is rejected at the counter, which is worse than not
   * offering it. The photoshoot keeps the twenty painted sets.
   */
  const passportPapers = useMemo(() => backdrops.filter((b) => b.group === "passport"), []);
  const stageBackdrops = useMemo(
    () => passportPapers.map((b) => ({ id: b.id, name: b.name, swatch: b.base })),
    [passportPapers],
  );
  // The stage wears the chosen paper while the lens is closed, so the room
  // looks like a studio instead of a dead panel.
  const stageBackdropPaint = useMemo(() => backdropCss(backdrop), [backdrop]);

  const cues = uploaded ? passportImportCues : passportCues;

  /** Guide fractions measured from the top of the frame. */
  const guide: StageGuide = useMemo(() => {
    const eye = 1 - spec.eyeFromBottom;
    const headSpan = (spec.headMin + spec.headMax) / 2;
    const top = Math.max(0.02, eye - headSpan * 0.42);
    const chin = Math.min(0.98, top + headSpan);
    return { headTop: top, chin, eye, radius: headSpan * 0.19 };
  }, [spec]);

  return (
    <div className="bg-bone">
      {/* status bar */}
      <div className="border-b border-line bg-paper/70 pt-[72px]">
        <div className="container-x flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-2 text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-ink-mute">
            <Link href="/" className="transition-colors hover:text-ink">Studio</Link>
            <span aria-hidden="true">/</span>
            <span className="text-ink">Passport space</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EngineChip label="Face engine" state={engine.fd} onRetry={() => bootEngines("fd")} />
            <EngineChip label="Backdrop engine" state={engine.mask} onRetry={() => bootEngines("mask")} />
            <span className="hidden text-[0.5625rem] font-medium uppercase tracking-[0.14em] text-ink-mute sm:inline">
              on-device · nothing uploaded
            </span>
          </div>
        </div>
      </div>

      <div className="container-x py-6 lg:py-8">
        {/* header + spec picker */}
        <div className="mb-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="display-lg text-[1.9rem] sm:text-[2.4rem]">Passport space</h1>
              <p className="mt-1 max-w-[38rem] text-[0.875rem] leading-relaxed text-ink-mute">
                Ada will talk you into position. Pick the document you need — the grid, the background rule and the eye line load from that authority's specification.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="focus-ring inline-flex items-center gap-2 rounded-full border border-line bg-paper px-3.5 py-2 text-[0.75rem] font-semibold text-ink transition-colors hover:border-brass hover:text-brass-deep"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 11V3m0 0L4.6 6.4M8 3l3.4 3.4M3 12.4v.6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Import a photo
            </button>
            <input
              ref={snapRef}
              type="file"
              accept="image/*"
              capture="user"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onImport(f);
                e.target.value = "";
              }}
            />
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImport(f);
              e.target.value = "";
            }} />
          </div>

          <div className="mt-4 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">
            {passportSpecs.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSpecId(s.id);
                  const preferred = backdrops.find((b) => b.kind === "solid" && b.safeFor?.includes(s.id));
                  if (preferred) setBackdropId(preferred.id);
                  setCaptured(null);
                  frameRef.current = null;
                }}
                aria-pressed={specId === s.id}
                className={cn(
                  "focus-ring flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all",
                  specId === s.id
                    ? "border-ink bg-ink text-bone shadow-soft"
                    : "border-line bg-paper text-ink hover:border-brass/60",
                )}
              >
                <span className="text-[1.05rem] leading-none" aria-hidden="true">{s.flag}</span>
                <span>
                  <span className="block text-[0.75rem] font-semibold leading-tight">{s.country}</span>
                  <span className={cn("block text-[0.625rem] leading-tight", specId === s.id ? "text-bone/70" : "text-ink-mute")}>
                    {s.document} · {s.widthMM}×{s.heightMM} mm
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_400px]">
          {/* stage column */}
          <div className="space-y-4">
            <StudioStage
              frameRef={previewRef}
              videoRef={camera.videoRef}
              aspect={aspect}
              label={`${spec.country} · ${spec.document}`}
              sublabel={`${spec.widthMM} × ${spec.heightMM} mm`}
              overlay="passport"
              guide={guide}
              flashKey={flashKey}
              face={face}
              status={camera.status}
              error={camera.error}
              hasFeed={hasFeed && showBg === "clean" ? true : hasFeed}
              onEnable={() => camera.start()}
              blockedByFrame={camera.blockedByFrame}
              onSystemCamera={() => snapRef.current?.click()}
              onImport={() => fileRef.current?.click()}
              mirror={mirror}
              qualityLabel={`${spec.pxW} × ${spec.pxH} px`}
              lowResHint={camera.status === "live" && !camera.sharp}
              backdropBackground={stageBackdropPaint}
              backdrops={{
                items: stageBackdrops,
                activeId: backdropId,
                onPick: setBackdropId,
              }}
              statusChip={{
                label: uploaded
                  ? "Imported photo"
                  : showBg === "raw"
                    ? "Raw camera"
                    : engine.mask === "ready"
                      ? "Backdrop live"
                      : "Mask loading",
                tone: uploaded ? "live" : showBg === "raw" ? "off" : engine.mask === "ready" ? "live" : "loading",
              }}
            />

            {/* shutter bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-paper p-3 shadow-soft">
              <button
                type="button"
                onClick={() => void capture()}
                disabled={busy}
                className={cn(
                  "focus-ring group inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-[0.8125rem] font-semibold transition-all",
                  checklist.ready ? "bg-ink text-bone hover:bg-ink-soft" : "bg-line/60 text-ink-mute",
                )}
              >
                <span className={cn("relative grid h-4 w-4 place-items-center rounded-full border-2", checklist.ready ? "border-bone" : "border-ink-mute/50")}>
                  <span className={cn("h-2 w-2 rounded-full transition-transform", checklist.ready ? "bg-bone group-hover:scale-125" : "bg-ink-mute/40")} />
                </span>
                {busy ? "Capturing…" : checklist.ready ? "Take the photograph" : "Shutter locked"}
              </button>

              <button
                type="button"
                onClick={() => setShowBg((v) => (v === "clean" ? "raw" : "clean"))}
                aria-pressed={showBg === "raw"}
                className="focus-ring inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-brass hover:text-brass-deep"
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M8 1.8v12.4M1.8 8h12.4" stroke="currentColor" strokeWidth="1.2" />
                </svg>
                {showBg === "clean" ? "See raw camera" : "See backdrop"}
              </button>

              <button
                type="button"
                onClick={() => setMirror((m) => !m)}
                className="focus-ring inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-brass hover:text-brass-deep"
                title="Mirroring only affects the preview, never the file"
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M6 2v12M10 2v12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  <path d="M6 5 2 8l4 3M10 5l4 3-4 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {mirror ? "Mirrored" : "True view"}
              </button>

              {camera.hasMultiple && !uploaded && (
                <button
                  type="button"
                  onClick={() => void camera.switchCamera()}
                  className="focus-ring inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-brass hover:text-brass-deep"
                >
                  Switch lens
                </button>
              )}

              {/*
                Which session am I in? The studio switches between a live
                sitting and a photograph on a file, and the two want different
                controls — mirroring and lens switching mean nothing to a
                JPEG. Saying it plainly here saves the visitor wondering
                whether the import was noticed at all.
              */}
              {uploaded ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-sage/40 bg-sage/10 px-3 py-2 text-[0.75rem] font-medium text-sage">
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M2 4.5h4l1.2-1.6h5.6a1 1 0 0 1 1 1V11a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                  </svg>
                  Working from your photo
                </span>
              ) : (
                camera.status === "live" && (
                  <span className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-2 text-[0.75rem] font-medium text-ink-mute">
                    <span className="h-1.5 w-1.5 rounded-full bg-ember" aria-hidden="true" />
                    Live camera
                  </span>
                )
              )}

              {uploaded && (
                <button
                  type="button"
                  onClick={() => setUploaded(null)}
                  className="focus-ring inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-brass hover:text-brass-deep"
                >
                  Use the camera instead
                </button>
              )}

              <div className="ml-auto flex items-center gap-2 pr-1 text-[0.6875rem] text-ink-mute">
                <span className="hidden sm:inline">Compliance</span>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[0.625rem] font-semibold tabular-nums", checklist.ready ? "bg-sage/10 text-sage" : "bg-brass/10 text-brass-deep")}>
                  {checklist.score}/100
                </span>
              </div>
            </div>

            {/* framing */}
            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[0.8125rem] font-semibold">Framing</h3>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[0.6875rem] text-ink-mute">
                    <input type="checkbox" checked={framing.auto > 0.5} onChange={(e) => setFraming((f) => ({ ...f, auto: e.target.checked ? 1 : 0 }))} className="accent-brass" />
                    Auto-frame my head
                  </label>
                  <button
                    type="button"
                    onClick={() => setFraming({ ...defaultFraming, headFraction: 0.59, eyeFromBottom: spec.eyeFromBottom })}
                    className="text-[0.6875rem] font-medium text-brass-deep underline decoration-brass/40 underline-offset-4 hover:decoration-brass"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="flex items-center justify-between text-[0.6875rem] font-medium text-ink-mute">
                    Zoom <span className="tabular-nums">{framing.zoom.toFixed(2)}×</span>
                  </span>
                  <input type="range" min={0.7} max={1.4} step={0.01} value={framing.zoom} onChange={(e) => setFraming((f) => ({ ...f, zoom: Number(e.target.value) }))} className="lm-range mt-2 w-full" />
                </label>
                <label className="block">
                  <span className="flex items-center justify-between text-[0.6875rem] font-medium text-ink-mute">
                    Head height <span className="tabular-nums">{Math.round(framing.headFraction * 100)}%</span>
                  </span>
                  <input type="range" min={0.35} max={0.85} step={0.005} value={framing.headFraction} onChange={(e) => setFraming((f) => ({ ...f, headFraction: Number(e.target.value) }))} className="lm-range mt-2 w-full" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="flex items-center justify-between text-[0.6875rem] font-medium text-ink-mute">
                    Vertical nudge <span className="tabular-nums">{framing.nudgeY > 0 ? "+" : ""}{(framing.nudgeY * 100).toFixed(0)}</span>
                  </span>
                  <input type="range" min={-1} max={1} step={0.02} value={framing.nudgeY} onChange={(e) => setFraming((f) => ({ ...f, nudgeY: Number(e.target.value) }))} className="lm-range mt-2 w-full" />
                </label>
              </div>
              <p className="mt-3 text-[0.6875rem] leading-relaxed text-ink-mute">
                The target band for {spec.country} is {Math.round(spec.headMin * 100)}–{Math.round(spec.headMax * 100)}% head height with the eyes at {Math.round(spec.eyeFromBottom * 100)}% from the bottom. Auto-frame reads your face and solves that for you.
              </p>
            </div>

            {/* backdrops */}
            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.8125rem] font-semibold">Backdrop</h3>
                <span
                  className={cn(
                    "text-[0.625rem] font-semibold uppercase tracking-[0.12em]",
                    backdrop.creative ? "text-ember" : backdropCompliant ? "text-sage" : "text-brass-deep",
                  )}
                >
                  {backdrop.creative
                    ? "not accepted by any authority"
                    : backdropCompliant
                      ? `${spec.country} compliant`
                      : `wants ${spec.backgroundLabel.toLowerCase()}`}
                </span>
              </div>
              <p className="mt-1 text-[0.75rem] text-ink-mute">{backdrop.note}</p>
              {backdrop.creative && (
                <p className="mt-2 rounded-lg border border-ember/30 bg-ember/5 px-2.5 py-2 text-[0.6875rem] leading-relaxed text-ember">
                  Shot on a plain, evenly lit red ground with no shadows on the face. You can photograph
                  straight onto it — but no passport authority in this studio accepts red, so keep the
                  result as a colour portrait rather than a document.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {backdrops.filter((b) => b.group === "passport").map((b) => {
                  const ok = b.safeFor?.includes(spec.id) ?? false;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBackdropId(b.id)}
                      aria-pressed={backdropId === b.id}
                      className={cn(
                        "focus-ring flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-[0.75rem] font-medium transition-all",
                        backdropId === b.id ? "border-ink text-ink" : "border-line text-ink-mute hover:border-brass/60 hover:text-ink",
                      )}
                    >
                      <span className="grid h-6 w-6 place-items-center overflow-hidden rounded-full border border-black/10" style={{ background: bgSwatch[b.id as keyof typeof bgSwatch] ?? b.base }}>
                        {ok && (
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="text-sage">
                            <path d="m2.5 6.2 2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                        {b.creative && (
                          <svg width="9" height="9" viewBox="0 0 12 12" fill="none" className="text-paper" aria-hidden="true">
                            <path d="M6 2v4.2M6 9.4v.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                          </svg>
                        )}
                      </span>
                      {b.name}
                      {b.creative && (
                        <span className="rounded-full bg-ember/10 px-1.5 py-0.5 text-[0.5625rem] font-semibold uppercase tracking-[0.08em] text-ember">
                          creative
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* right rail */}
          <div className="space-y-4">
            <AdaCoach
              cues={cues}
              statusLine={statusLine}
              active={hasFeed}
              onEnabledChange={(on) => postureVoice.current?.setMuted(!on)}
            />

            <ChecklistPanel checklist={checklist} />

            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.8125rem] font-semibold">Your frame</h3>
                {captured && (
                  <span className="text-[0.625rem] uppercase tracking-[0.14em] text-ink-mute">
                    {new Date(captured.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                )}
              </div>

              {captured ? (
                <>
                  <div className="mt-3 overflow-hidden rounded-xl border border-line bg-bone">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={captured.dataUrl} alt={`Captured ${spec.country} ${spec.document} photograph`} className="mx-auto block h-auto max-h-[340px] w-auto" />
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    {[
                      { k: "Size", v: `${spec.widthMM}×${spec.heightMM}` },
                      { k: "Pixels", v: `${spec.pxW}×${spec.pxH}` },
                      { k: "DPI", v: `${spec.dpi}` },
                    ].map((d) => (
                      <div key={d.k} className="rounded-lg border border-line bg-bone/50 px-1.5 py-2">
                        <dt className="text-[0.5625rem] uppercase tracking-[0.12em] text-ink-mute">{d.k}</dt>
                        <dd className="mt-0.5 text-[0.6875rem] font-semibold tabular-nums">{d.v}</dd>
                      </div>
                    ))}
                  </dl>

                  <div className="mt-3 space-y-2">
                    <button type="button" onClick={() => exportFrame("portal")} className="focus-ring flex w-full items-center justify-between rounded-xl bg-ink px-3.5 py-2.5 text-left text-[0.75rem] font-semibold text-bone transition-colors hover:bg-ink-soft">
                      <span>Upload file <span className="font-normal text-bone/70">— 600 px wide</span></span>
                      <ArrowDown />
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => exportFrame("native")} className="focus-ring rounded-xl border border-line px-3 py-2.5 text-left text-[0.75rem] font-medium transition-colors hover:border-brass">
                        Print quality
                        <span className="block text-[0.625rem] font-normal text-ink-mute">{spec.pxW}×{spec.pxH} px</span>
                      </button>
                      <button type="button" onClick={() => exportFrame("print")} className="focus-ring rounded-xl border border-line px-3 py-2.5 text-left text-[0.75rem] font-medium transition-colors hover:border-brass">
                        600 dpi master
                        <span className="block text-[0.625rem] font-normal text-ink-mute">laboratory print</span>
                      </button>
                    </div>
                    <button type="button" onClick={() => exportSheet(sheetCapacity({ w: spec.widthMM, h: spec.heightMM }))} className="focus-ring flex w-full items-center justify-between rounded-xl border border-line px-3.5 py-2.5 text-left text-[0.75rem] font-medium transition-colors hover:border-brass">
                      <span>4×6 print sheet <span className="font-normal text-ink-mute">— {sheetCapacity({ w: spec.widthMM, h: spec.heightMM })} copies at true size</span></span>
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2 10.5h10M2 3.5h10M2 7h10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" /></svg>
                    </button>
                  </div>
                  <p className="mt-2 text-[0.625rem] leading-relaxed text-ink-mute">
                    Files carry 300/600 dpi metadata and true millimetre dimensions. Nothing is uploaded.
                  </p>
                </>
              ) : (
                <div className="mt-3 grid place-items-center rounded-xl border border-dashed border-line bg-bone/40 px-4 py-10 text-center">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" className="text-ink-mute/50" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.2" />
                    <circle cx="9" cy="10" r="1.6" stroke="currentColor" strokeWidth="1.2" />
                    <path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                  </svg>
                  <p className="mt-2 text-[0.75rem] leading-relaxed text-ink-mute">
                    When the checklist is green, take the photograph.<br />Your frame and exports appear here.
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.8125rem] font-semibold">{spec.country} {spec.document} — specification</h3>
                <span className="text-[1rem]" aria-hidden="true">{spec.flag}</span>
              </div>
              <dl className="mt-3 space-y-1.5 text-[0.75rem]">
                {[
                  ["Print size", `${spec.widthMM} × ${spec.heightMM} mm`],
                  ["Head height", `${Math.round(spec.headMin * 100)}–${Math.round(spec.headMax * 100)}% of frame`],
                  ["Eye line", `~${Math.round(spec.eyeFromBottom * 100)}% from the bottom`],
                  ["Background", spec.backgroundLabel],
                  ["Eyewear", spec.glasses],
                  ["Expression", spec.expression],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line/60 pb-1.5 last:border-0">
                    <dt className="text-ink-mute">{k}</dt>
                    <dd className="text-right font-medium text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              <ul className="mt-3 space-y-1.5">
                {spec.notes.map((n) => (
                  <li key={n} className="flex gap-2 text-[0.6875rem] leading-relaxed text-ink-mute">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brass" aria-hidden="true" />
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 grid gap-4 rounded-2xl border border-line bg-paper/60 p-5 sm:grid-cols-3">
          {[
            { t: "Light first", d: "Find a window. Face it. Never shoot with a light source behind you — that's what causes the halo and the shadow on the backdrop." },
            { t: "Distance matters", d: "Camera at eye level, arm's length away. Too close exaggerates the nose; too far flattens the face." },
            { t: "Then wardrobe", d: "On a white background, wear something darker than your skin tone. White shirts disappear into the sweep." },
          ].map((c) => (
            <div key={c.t}>
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-brass-deep">{c.t}</p>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-mute">{c.d}</p>
            </div>
          ))}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-5 left-1/2 z-50 w-[min(92vw,26rem)] -translate-x-1/2 animate-fade-up rounded-xl border border-line bg-ink px-4 py-3 text-[0.8125rem] text-bone shadow-lift"
        >
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brass-light" aria-hidden="true" />
            <p className="flex-1">{toast}</p>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Dismiss"
              className="pointer-events-auto -m-1 shrink-0 rounded p-1 text-bone/62 transition-colors hover:text-bone"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ArrowDown() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M7 2v8m0 0L4 7m3 3 3-3M2 12h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
