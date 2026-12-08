"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { downloadSingle, downloadPrintSheet, sheetCapacity } from "@/lib/print";
import { useToast } from "@/lib/use-toast";
import { cn } from "@/lib/classes";
import { evaluateChecklist } from "@/lib/checklist";
import { PostureVoice } from "@/lib/posture-voice";
import { defaultFraming, renderFrame, type Framing } from "@/lib/composite";
import { analyseFrame, FaceTracker, type FaceSnapshot, type LumaStats } from "@/lib/vision";
import { passportSpecs, framingFor } from "@/lib/studio";
import { useCamera } from "@/lib/use-camera";
import { ada } from "@/lib/voice";
import { saveCapture } from "@/lib/print";
import { passportCues, passportImportCues } from "@/lib/cues";
import StudioStage, { type StageGuide } from "./studio-stage";
import AdaCoach from "./ada-coach";
import EngineChip from "./engine-chip";
import ChecklistPanel from "./checklist-panel";

/**
 * Larger than the old 760. A passport head has to be judged against the grid,
 * and judging it in a small window is how people end up with a frame that
 * fails the checklist after they have already stood up.
 */
const PREVIEW_WIDTH = 1080;

export default function PassportStudio() {
  const camera = useCamera();
  const [specId, setSpecId] = useState("ng");
  /*
   * Frame at the bottom of the authority's head band, not the middle.
   *
   * The band is 50–69% for Nigeria, and both ends pass — but the size of the
   * head decides how much body fits underneath it, and that is the whole
   * difference between a passport portrait and a face crop. At 69% there is
   * room for the chin and the collarbone; at 50% the frame reaches the
   * armpit, which is the head-and-shoulders composition people actually mean.
   * So the studio takes the most generous frame that still passes, and the
   * chest follows from it arithmetically instead of being guessed at.
   */
  const [framing, setFraming] = useState<Framing>({
    ...defaultFraming,
    ...framingFor(passportSpecs[0]),
  });
  const [face, setFace] = useState<FaceSnapshot | null>(null);
  const [luma, setLuma] = useState<LumaStats | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [captured, setCaptured] = useState<{ dataUrl: string; at: number } | null>(null);
  const [uploaded, setUploaded] = useState<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(false);
  const { message: toast, show: setToast, clear: clearToast } = useToast();
  /**
   * Only the face engine now. The passport space shows the camera exactly as
   * it sees you — no segmentation, no cut-out, no painted paper. That also
   * retires a whole model that could fail to load, which is one less engine
   * standing between a visitor and a photograph.
   */
  const [engine, setEngine] = useState<{ fd: "loading" | "ready" | "failed" }>({ fd: "loading" });
  const [mirror, setMirror] = useState(true);

  const trackerRef = useRef<FaceTracker | null>(null);
  const postureVoice = useRef<PostureVoice | null>(null);
  if (!postureVoice.current) postureVoice.current = new PostureVoice();
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const analyseAt = useRef(0);
  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const snapRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const faceRef = useRef<FaceSnapshot | null>(null);
  /**
   * Auto-shoot. When the checklist has been green and steady for long enough,
   * the studio takes the frame itself.
   *
   * The arming delay matters: a face that flashes through the correct position
   * on its way somewhere else must not trigger a photograph. `goodSince` is
   * reset by any frame that drops out of compliance, so this counts a held
   * posture, not a lucky sample.
   */
  const [autoShoot, setAutoShoot] = useState(true);
  const goodSince = useRef<number | null>(null);
  const autoFired = useRef(false);
  /** when the studio last fired itself — guards against a flicker re-arming */
  const lastAutoAt = useRef(0);
  const postureAnnounced = useRef(false);
  /** seconds left before the studio fires, or null when it is not about to */
  const [countdown, setCountdown] = useState<number | null>(null);
  /**
   * Ada's confirmation is a moment, not a state: she says it once when the
   * posture comes good. The words stay on the stage while it holds.
   */
  const [postureGood, setPostureGood] = useState(false);

  const spec = useMemo(() => passportSpecs.find((s) => s.id === specId) ?? passportSpecs[0], [specId]);
  const aspect = spec.widthMM / spec.heightMM;
  const hasFeed = camera.status === "live" || !!uploaded;

  useEffect(() => {
    faceRef.current = face;
  }, [face]);

  /* ---------------- engine boot ---------------- */
  const bootEngines = useCallback(() => {
    const tracker = trackerRef.current ?? new FaceTracker();
    trackerRef.current = tracker;
    setEngine({ fd: "loading" });
    tracker.init().then(() => setEngine({ fd: tracker.ready ? "ready" : "failed" }));
  }, []);

  useEffect(() => {
    bootEngines();
    return () => {
      trackerRef.current?.close();
    };
  }, [bootEngines]);

  /* ---------------- live render loop ---------------- */
  /**
   * A clean camera, nothing else.
   *
   * No segmentation, no painted paper, no cut-out. What you see is the lens —
   * cropped to the document's proportions and framed by the grid. Every model
   * removed from this path is one fewer thing that can fail, drift, or smear
   * an edge on the way to a photograph.
   */
  const draw = useCallback(async () => {
    const video = camera.videoRef.current;
    const out = previewRef.current;
    if (!out) return;
    const source = uploaded ?? video;
    if (!source) return;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;

    const snap = await trackerRef.current?.tick(source);
    if (snap) setFace(snap);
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
        // No backdrop and no mask: renderFrame's maskless path is exactly the
        // clean camera, and it is the same path the capture uses.
        backdrop: null,
        mask: null,
        face: faceBox,
        framing,
        showRaw: true,
        // Display-only grade: a touch of contrast and life. The capture below
        // renders untouched, because a passport photograph that has been
        // retouched is no longer a passport photograph.
        grade: "camera",
      });
    }

    const now = performance.now();
    if (now - analyseAt.current > 640) {
      analyseAt.current = now;
      const a = analyseFrame(out, faceBox, null);
      setLuma(a.luma);
    }
  }, [aspect, camera.videoRef, framing, uploaded]);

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
        // The studio no longer paints or claims a background, so the
        // background row is out of scope. It used to score "wants pure white"
        // against a paper the visitor had chosen, which was noise.
        backdropIsCompliant: null,
        detectorReady: engine.fd === "ready",
      }),
    [spec, face, luma, engine.fd],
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
    if (checklist.ready) {
      if (uploaded) return "You're ready. The frame is compliant — take the photograph when you like.";
      if (!autoShoot) return "You're ready. The frame is compliant — the shutter is yours.";
      return countdown === null
        ? "You're ready. Hold that posture and I'll take it."
        : `Posture confirmed. Shooting in ${countdown}…`;
    }
    return "Almost there. Everything is inside range — read the checklist for the last detail.";
  }, [hasFeed, checklist, uploaded, autoShoot, countdown]);

  /* ---------------- capture at print resolution ---------------- */
  /**
   * Take the frame.
   *
   * `auto` is set when the studio fires the shutter itself because the posture
   * held. It changes only the wording — never whether a frame is allowed — so
   * an automatic shot is held to exactly the same standard as a manual one.
   */
  const capture = useCallback(async (auto = false) => {
    if (!checklist.ready) {
      setToast("The shutter is locked — fix the red items in the checklist first.");
      void ada().speak("Not yet. Look at the red line in your checklist and fix that first.");
      return;
    }
    const source = uploaded ?? camera.videoRef.current;
    if (!source) return;
    setFlashKey((k) => k + 1);
    setBusy(true);
    try {
      /*
       * Export at 600 dpi for the print size, not a fixed 1100px long edge.
       * A passport head is cropped out of the sensor, so resolution here is
       * multiplied by the crop ratio: asking for more pixels than the sensor
       * has costs nothing and keeps the head from going soft when the file is
       * printed at 35×45mm.
       */
      const W = Math.max(420, Math.round((spec.widthMM / 25.4) * 600));
      const H = Math.max(420, Math.round((spec.heightMM / 25.4) * 600));
      const hi = document.createElement("canvas");
      hi.width = W;
      hi.height = H;
      const ctx = hi.getContext("2d");
      if (ctx) {
        renderFrame({
          ctx,
          w: hi.width,
          h: hi.height,
          video: source,
          // Clean camera: no backdrop, no cut-out. What the lens saw, cropped
          // to the document. No grade either — a retouched passport is not a
          // passport.
          backdrop: null,
          mask: null,
          face: face?.face ?? null,
          framing,
          showRaw: true,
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
        },
      });

      const v = ada();
      if (v.enabled) {
        await v.speak(
          auto
            ? "That's your posture, so I took it for you. Check the frame — if you'd rather try again, take another as many times as you like."
            : checklist.score >= 95
              ? "Captured. That frame is excellent. Your export options are below."
              : "Captured. Review the frame, then export when you're happy.",
        );
      }
    } finally {
      setBusy(false);
    }
  }, [checklist, face, framing, spec, uploaded, camera.videoRef]);

  /* ---------------- auto-shoot ---------------- */
  /**
   * How long the posture has to hold before the studio trusts it.
   *
   * Two beats do different jobs. ARM_MS is the proof beat: the checklist has
   * to be green and stay green, because a face passing through the right
   * position on its way somewhere else must not be photographed. COUNT_IN is
   * the visible warning — the visitor sees "2, 1" and can hold still through
   * it. Firing the instant the frame went green felt like a glitch.
   *
   * This runs on its own clock rather than off the render that follows each
   * face tick. Deriving the countdown from `Date.now()` at render time meant
   * the whole thing depended on the detector producing fresh work forever; a
   * visitor who held perfectly still would have stalled the countdown at the
   * exact moment they were doing everything right.
   */
  const ARM_MS = 900;
  const COUNT_IN = 2;

  /** latest compliance, readable from the timer without re-arming it */
  const readyRef = useRef(false);
  useEffect(() => {
    readyRef.current = checklist.ready;
  }, [checklist.ready]);

  useEffect(() => {
    const live = autoShoot && hasFeed && !uploaded && !busy && camera.status === "live";

    if (!live) {
      goodSince.current = null;
      setCountdown(null);
      setPostureGood(false);
      return;
    }

    const id = window.setInterval(() => {
      /*
       * A real wobble re-arms the shutter, but a one-frame flicker in the
       * checklist must not — at 6 fps a twitching detector would otherwise
       * fire a shot every few hundred milliseconds. Two and a half seconds is
       * long enough to cover detector noise, short enough that a visitor who
       * genuinely sat back and tried again is not left waiting.
       */
      if (!readyRef.current) {
        if (autoFired.current && Date.now() - lastAutoAt.current < 2500) return;
        // Any frame that drops out of compliance restarts the hold *and* the
        // countdown. A wobble mid-count cancels rather than shooting a wobble.
        // Losing the posture is also what re-arms auto-shoot: one photograph
        // per posture, then the visitor has to move and settle again. Without
        // that latch the studio fires every three seconds for as long as
        // somebody can stand still, which is the worst possible behaviour —
        // it looks like a bug, and the frames it produces are all identical.
        goodSince.current = null;
        autoFired.current = false;
        setCountdown(null);
        setPostureGood(false);
        return;
      }

      if (goodSince.current === null) {
        goodSince.current = Date.now();
        setPostureGood(true);
        return;
      }

      // Already took this posture's photograph. Stay green and stay quiet
      // until the posture is actually lost — that is what re-arms the shutter.
      if (autoFired.current) return;

      const age = Date.now() - goodSince.current;
      if (age < ARM_MS) return;

      const remaining = COUNT_IN - Math.floor((age - ARM_MS) / 1000);
      if (remaining > 0) {
        setCountdown(remaining);
        return;
      }

      setCountdown(null);
      autoFired.current = true;
      lastAutoAt.current = Date.now();
      void capture(true);
    }, 150);

    return () => window.clearInterval(id);
  }, [autoShoot, hasFeed, uploaded, busy, camera.status, capture]);


  /*
   * The confirmation, said once.
   *
   * PostureVoice already watches the same checklist and speaks the moment the
   * frame settles — this is the latch so the *spoken* line and the visible
   * one agree, and so a brief flicker does not re-announce itself. Only for
   * the live camera: an imported JPEG has no posture to hold.
   */
  useEffect(() => {
    if (!hasFeed || uploaded) return;
    if (!checklist.ready) return;
    if (postureAnnounced.current) return;
    postureAnnounced.current = true;
    const t = setTimeout(() => setToast("Posture confirmed — hold still, Ada has the shutter."), 300);
    return () => clearTimeout(t);
  }, [checklist.ready, hasFeed, uploaded]);

  /* a fresh sitting forgets the announcement */
  useEffect(() => {
    if (!checklist.ready) postureAnnounced.current = false;
  }, [checklist.ready]);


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
  const cues = uploaded ? passportImportCues : passportCues;

  /** Guide fractions measured from the top of the frame. */
  const guide: StageGuide = useMemo(() => {
    /*
     * Draw the band the studio actually frames to, not the authority's outer
     * limits. The overlay used to place the head box from `headMin..headMax`,
     * which is a range the solver never targets — the grid and the crop were
     * describing different photographs, and the visible result was a face
     * that sat outside its own guide while the checklist said it was fine.
     *
     * `framingFor` is the same function the crop solver uses, so the gold box
     * now traces exactly where the head will land in the exported file.
     */
    const f = framingFor(spec);
    const eye = 1 - f.eyeFromBottom;
    const headSpan = f.headFraction;
    // The eye sits 0.4296 head-heights above the chin.
    let chin = eye + (0.58 / 1.35) * headSpan;
    let top = chin - headSpan;

    /*
     * A wide band can put the crown above the top of the frame — the UK frames
     * a 71% head, whose box would start 0.5% above it. Slide the whole guide
     * down by the overflow rather than clamping the top alone, which would
     * have quietly shrunk the box and stopped it matching the crop.
     */
    const overflow = 0.005 - top;
    if (overflow > 0) {
      top += overflow;
      chin += overflow;
    }

    return {
      headTop: top,
      chin: Math.min(0.995, chin),
      eye: Math.min(0.995, eye + Math.max(0, overflow)),
      radius: headSpan * 0.19,
    };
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
            <EngineChip label="Face engine" state={engine.fd} onRetry={() => bootEngines()} />
            <span className="hidden text-[0.5625rem] font-medium uppercase tracking-[0.14em] text-ink-mute sm:inline">
              on-device · nothing uploaded
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[92rem] px-5 py-6 md:px-8 lg:py-8 xl:px-10">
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
                  // The eye line and the chest target belong to the authority,
                  // not to whoever was selected before. Carrying the old ones
                  // over framed a US 51×51mm square with the UK's eye height.
                  setFraming((f) => ({
                    ...f,
                    ...framingFor(s),
                  }));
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

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]">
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
              hasFeed={hasFeed}
              onEnable={() => camera.start()}
              blockedByFrame={camera.blockedByFrame}
              onSystemCamera={() => snapRef.current?.click()}
              onImport={() => fileRef.current?.click()}
              mirror={mirror}
              qualityLabel={`${spec.pxW} × ${spec.pxH} px`}
              lowResHint={camera.status === "live" && !camera.sharp}
              statusChip={{
                label: uploaded
                  ? "Imported photo"
                  : postureGood
                    ? "Posture confirmed"
                    : "Clean camera",
                tone: uploaded || postureGood ? "live" : "live",
              }}
            >
              {/*
                Ada's confirmation, on the glass.
                Spoken words are gone the moment they are spoken and the right
                rail is a glance away from the face — so the confirmation that
                the posture landed sits where the visitor is already looking.
              */}
              {!uploaded && postureGood && hasFeed && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4">
                  <div className="flex items-center gap-2 rounded-full border border-sage/40 bg-ink/85 px-3.5 py-2 text-[0.75rem] font-medium text-bone shadow-lift backdrop-blur-sm">
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="text-sage">
                      <path d="M2.5 8.4 6 11.9l7.5-7.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Posture confirmed
                    <span className="text-bone/55">·</span>
                    <span className="tabular-nums text-bone/80">
                      {countdown === null ? "hold still" : `${countdown}s`}
                    </span>
                  </div>
                </div>
              )}

              {/* the visible warning before the studio fires */}
              {countdown !== null && (
                <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center" aria-hidden="true">
                  <div
                    key={countdown}
                    className="grid h-24 w-24 place-items-center rounded-full border border-bone/30 bg-ink/45 text-[2.4rem] font-semibold tabular-nums text-bone shadow-lift backdrop-blur-sm animate-pulse-ring"
                  >
                    {countdown}
                  </div>
                </div>
              )}
            </StudioStage>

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
                {busy
                  ? "Capturing…"
                  : checklist.ready
                    ? autoShoot && !uploaded
                      ? "Take it now"
                      : "Take the photograph"
                    : "Shutter locked"}
              </button>

              <button
                type="button"
                onClick={() => setAutoShoot((v) => !v)}
                aria-pressed={autoShoot}
                className={cn(
                  "focus-ring inline-flex items-center gap-2 rounded-full border px-3.5 py-2.5 text-[0.75rem] font-medium transition-colors",
                  autoShoot
                    ? "border-sage/50 bg-sage/10 text-sage hover:border-sage"
                    : "border-line text-ink-mute hover:border-brass hover:text-brass-deep",
                )}
                title={
                  autoShoot
                    ? "The studio fires the shutter itself once your posture holds"
                    : "You press the shutter yourself"
                }
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2.5 8.4 6 11.9l7.5-7.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {autoShoot ? "Auto-shoot on" : "Auto-shoot off"}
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
                    onClick={() =>
                      setFraming({
                        ...defaultFraming,
                        ...framingFor(spec),
                      })
                    }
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
                {spec.country} accepts a head between {Math.round(spec.headMin * 100)}–{Math.round(spec.headMax * 100)}% of
                the frame, eyes at {Math.round(spec.eyeFromBottom * 100)}% from the bottom. This studio frames
                near the larger end ({Math.round(framingFor(spec).headFraction * 100)}%), because the head size is what
                decides how much of your chest fits underneath — a bigger head means a tighter crop, and at the top of
                the band the frame stops at the collarbone. Auto-frame reads your face and solves it; the sliders are
                there if you want to override it.
              </p>
            </div>

            {/*
              The studio no longer paints a background, so this is guidance
              rather than a picker. It names what the chosen authority wants
              and tells the visitor how to get there with the room they have —
              the camera shows the real room and says so.
            */}
            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[0.8125rem] font-semibold">Background</h3>
                <span className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-brass-deep">
                  {spec.country} wants {spec.backgroundLabel.toLowerCase()}
                </span>
              </div>
              <p className="mt-1 text-[0.75rem] leading-relaxed text-ink-mute">
                This studio shows the camera exactly as it sees you — no painted paper, no cut-out. Stand
                against a plain, evenly lit wall in a shirt darker than your skin and the frame will be
                right without any editing.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {["Face a window", "No light behind you", "Plain wall close behind", "Shirt darker than your skin"].map((tip) => (
                  <span
                    key={tip}
                    className="rounded-full border border-line bg-bone/60 px-2.5 py-1 text-[0.6875rem] font-medium text-ink-mute"
                  >
                    {tip}
                  </span>
                ))}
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
                    {autoShoot && !uploaded
                      ? "When the checklist turns green, hold still and the shutter fires itself."
                      : "When the checklist is green, take the photograph."}
                    <br />Your frame and exports appear here.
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
            { t: "Light first", d: "Find a window. Face it. Never shoot with a light source behind you — that's what leaves a shadow on the wall and a dark rim around your head." },
            { t: "Distance matters", d: "Camera at eye level, arm's length away. Too close exaggerates the nose; too far flattens the face." },
            { t: "Then wardrobe", d: "Whatever is behind you, wear something darker than your skin tone. A pale shirt and a pale wall leave your shoulders with no edge." },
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
