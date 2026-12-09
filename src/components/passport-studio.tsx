"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { downloadSingle, downloadPrintSheet, sheetCapacity } from "@/lib/print";
import { useToast } from "@/lib/use-toast";
import { cn } from "@/lib/classes";
import { evaluateChecklist } from "@/lib/checklist";
import { PostureVoice } from "@/lib/posture-voice";
import { computeGeometry, defaultFraming, renderFrame, type Framing } from "@/lib/composite";
import type { Checklist } from "@/lib/checklist";
import { analyseFrame, FaceTracker, type FaceSnapshot, type LumaStats } from "@/lib/vision";
import { portraitFormat, framingFor } from "@/lib/studio";
import { useCamera } from "@/lib/use-camera";
import { ada } from "@/lib/voice";
import { saveCapture } from "@/lib/print";
import { passportCues, passportImportCues } from "@/lib/cues";
import StudioStage, { type StageGuide } from "./studio-stage";
import AdaCoach from "./ada-coach";
import EngineChip from "./engine-chip";

/**
 * Larger than the old 760. A passport head has to be judged against the grid,
 * and judging it in a small window is how people end up with a frame that
 * fails the checklist after they have already stood up.
 */
/**
 * A cheap structural fingerprint of a checklist.
 *
 * Used to decide whether a recomputed checklist is actually *different*, so the
 * object identity that effects and callbacks depend on survives ordinary
 * detector jitter. Pass/fail state and the numbers are what matter; the fix
 * copy is implied by them.
 */
function signature(c: Checklist) {
  return `${c.score}|${c.ready ? 1 : 0}|${c.blocking.length}|` +
    c.checks.map((k) => `${k.id}:${k.state}:${k.value}`).join(",");
}

const PREVIEW_WIDTH = 1080;

export default function PassportStudio() {
  const camera = useCamera();
  /*
   * One composition, not a picker.
   *
   * This used to be a country id with seven flags above the camera. Choosing a
   * country changed the head-size band underneath, which changed how much body
   * fit in shot — so two visitors using the same booth were being framed for
   * different photographs. Head-to-shoulders is now the format.
   */
  const format = portraitFormat;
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
  /*
   * Fixed, not adjustable.
   *
   * There used to be sliders here for zoom and head height, and a "reset"
   * button — a framing console under a booth. But the numbers were never the
   * visitor's to choose: `framingFor` derives them from the one composition,
   * and a passport photograph has no taste to express. The auto-solver already
   * places the head; nothing on the surface needed to move.
   */
  const [framing] = useState<Framing>({
    ...defaultFraming,
    ...framingFor(),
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
  /**
   * Silences Ada's cue script.
   *
   * The script is ninety seconds of general advice; the checklist is specific
   * about the frame in front of the camera. When the studio has something to
   * say, it says it, and the monologue gets out of the way — otherwise a
   * correction is dropped because she is still talking about hair.
   */
  const yieldScript = useRef<(() => void) | null>(null);
  const handOffScript = useCallback((stop: () => void) => {
    yieldScript.current = stop;
  }, []);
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
  /** synchronous re-entrancy guard — `busy` state is one render behind */
  const busyRef = useRef(false);
  /** when the studio last fired itself — guards against a flicker re-arming */
  const lastAutoAt = useRef(0);
  const postureAnnounced = useRef(false);
  /**
   * Ada's confirmation is a moment, not a state: she says it once when the
   * posture comes good. The words stay on the stage while it holds.
   */
  const [postureGood, setPostureGood] = useState(false);
  /**
   * Seconds left before the studio fires, or null when it is not about to.
   *
   * 3 → 2 → 1 while the posture keeps standing. Any frame that drops out of
   * compliance cancels it back to null: the count is a promise about *this*
   * posture, and it must not carry over to a body that has moved.
   */
  const [countdown, setCountdown] = useState<number | null>(null);

  const spec = format;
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
  /**
   * Can this camera position supply a head-to-shoulders frame?
   *
   * A 16:9 webcam has 560px of vertical room in a 35:45 crop. If the visitor's
   * head alone needs more than that, no amount of crop maths gives them
   * shoulders — they have to step back. Computing it here means the checklist
   * can say so instead of the frame silently coming out tighter than the guide
   * is drawing.
   */
  const tooClose = useMemo(() => {
    const src = uploaded ?? camera.videoRef.current;
    if (!face?.face || !src) return false;
    const vw = src instanceof HTMLVideoElement ? src.videoWidth || 1280 : src.width;
    const vh = src instanceof HTMLVideoElement ? src.videoHeight || 720 : src.height;
    if (!vw || !vh) return false;
    return computeGeometry(vw, vh, aspect, face.face, framing).tooClose === true;
  }, [face, framing, aspect, uploaded, camera.videoRef, luma]);

  /*
   * A fresh checklist object every detector tick is fine for rendering and
   * poison for anything that keys an effect off it. `capture` depends on this,
   * auto-shoot depends on `capture`, and the auto-shoot interval needs ~2.9
   * seconds of unbroken life to run its hold and count-in. At 6 fps it was being
   * rebuilt every 167 ms, so the settle could never complete: **the
   * auto-shoot could never fire at all**, no matter how still the visitor stood.
   *
   * The object is now only replaced when the checks actually change, so the
   * downstream callbacks keep their identity while someone holds a posture.
   */
  const checklistNext = useMemo(
    () =>
      evaluateChecklist(spec, face, luma, {
        // The studio no longer paints or claims a background, so the
        // background row is out of scope. It used to score "wants pure white"
        // against a paper the visitor had chosen, which was noise.
        backdropIsCompliant: null,
        detectorReady: engine.fd === "ready",
        tooClose,
      }),
    [spec, face, luma, engine.fd, tooClose],
  );
  const checklistRef = useRef(checklistNext);
  if (signature(checklistNext) !== signature(checklistRef.current)) {
    checklistRef.current = checklistNext;
  }
  const checklist = checklistRef.current;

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
      return "You're ready. Hold that posture and I'll take it.";
    }
    return "Almost there. Everything is inside range — one detail left.";
  }, [hasFeed, checklist, uploaded, autoShoot]);

  /* ---------------- capture at print resolution ---------------- */
  /**
   * Take the frame.
   *
   * `auto` is set when the studio fires the shutter itself because the posture
   * held. It changes only the wording — never whether a frame is allowed — so
   * an automatic shot is held to exactly the same standard as a manual one.
   */
  const capture = useCallback(async (auto = false) => {
    /*
     * Re-entrancy guard.
     *
     * Capture is called from three places — the shutter button, the readiness
     * edge and the polling timer — and it takes a few hundred milliseconds
     * (it renders at print resolution). Without this, two of them racing meant
     * two photographs from one posture, two flashes, and a second "That's your
     * posture" a moment after the first.
     */
    if (busyRef.current) return;
    if (!checklist.ready) {
      setToast("The shutter is locked — fix the red items in the checklist first.");
      void ada().speak("Not yet. Look at the red line in your checklist and fix that first.");
      return;
    }
    const source = uploaded ?? camera.videoRef.current;
    if (!source) return;
    setFlashKey((k) => k + 1);
    busyRef.current = true;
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
        label: spec.name,
        dataUrl: thumb.toDataURL("image/jpeg", 0.8),
        createdAt: Date.now(),
        meta: {
          country: spec.name,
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
      busyRef.current = false;
      setBusy(false);
    }
  }, [checklist, face, framing, spec, uploaded, camera.videoRef]);

  /* ---------------- auto-shoot ---------------- */
  /*
   * The proof beat is gone; the count-in replaced it.
   *
   * There used to be a 900ms hold followed by an audible "2, 1", and then — for
   * one version — no delay at all, firing the instant the frame came good.
   * Neither was right. Firing instantly is startling: the visitor has just been
   * told their head is straight, and a flash arrives in the same breath. Three
   * visible seconds lets them recognise "this is the one" and settle without
   * making them wait.
   *
   * The confirmation that the frame is stable is already carried by
   * `checklist.ready`, which needs three consecutive good observations and no
   * failing check. So there is no separate proof beat to wait out.
   */

  /** latest compliance, readable from the timer without re-arming it */
  const readyRef = useRef(false);
  useEffect(() => {
    readyRef.current = checklist.ready;
  }, [checklist.ready]);



  /*
   * Everything the shutter decision needs, in refs, so the interval is mounted
   * once and simply *read* the current values.
   *
   * Bumping these refs through effects used to mean the interval had to live
   * inside the effect that owned them — and therefore died and was reborn on
   * every render where any dependency changed identity. A hold cannot
   * survive being restarted every few hundred milliseconds, which is exactly
   * how auto-shoot came to never fire.
   */
  const captureRef = useRef(capture);
  useEffect(() => {
    captureRef.current = capture;
  }, [capture]);
  const liveRef = useRef(false);

  /*
   * Should the shutter be armed at all right now?
   *
   * Published to a ref rather than closing over it, so the single timer below
   * keeps running across renders and only changes what it does.
   *
   * `busy` is deliberately NOT part of this. Capturing a photograph makes the
   * studio busy for a few hundred milliseconds, and while disarmed the latch
   * below was reset — erasing the record that this posture had already been
   * photographed. The shutter then re-armed itself against an unchanged
   * posture and fired again. `captureRef.current` already refuses to run while
   * busy; the arming condition must not undo the latch that stops a second
   * shot.
   */
  liveRef.current = autoShoot && hasFeed && !uploaded && camera.status === "live";

  /**
   * Fire on the edge, not on the next poll.
   *
   * The timer below polls every 150 ms, and the old flow was: readiness flips
   * true → timer notices → starts a hold → next tick fires. That is up to two
   * ticks of pure latency for no benefit, because "ready" is already the
   * settled answer — it is computed from three consecutive good observations
   * and no failing check.
   *
   * Reacting to the transition means the shutter goes the moment the frame is
   * declared right. The timer still exists as the path for everything the edge
   * cannot see (re-arming, the wobble guard), so this is an addition, not a
   * replacement. `autoFired` is shared, so the two paths cannot both fire.
   */
  const COUNT_FROM = 3;
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    if (!checklist.ready) {
      setSettling(false);
      setCountdown(null);
      return;
    }
    if (!liveRef.current) return;
    if (autoFired.current) return;
    // Count once per posture; the latch is released by losing the frame.
    setSettling(true);
    setPostureGood(true);
  }, [checklist.ready]);

  /*
   * The count-in.
   *
   * Firing the instant the frame came good was too abrupt: the visitor has
   * just been told their head is straight and *why*, and a flash arrives in the
   * same breath. Three visible seconds is enough to recognise "this is the one"
   * and settle, and it is short enough not to test anyone's patience.
   *
   * The count lives on its own interval and reads readiness from a ref, so it
   * is never torn down by a re-render — the same mistake that once stopped the
   * shutter firing at all. Losing the posture cancels it outright.
   */
  useEffect(() => {
    if (!settling) return;
    let left = COUNT_FROM;
    setCountdown(left);

    const id = window.setInterval(() => {
      if (autoFired.current || !readyRef.current || !liveRef.current) {
        window.clearInterval(id);
        setCountdown(null);
        return;
      }
      left -= 1;
      if (left <= 0) {
        window.clearInterval(id);
        setCountdown(null);
        autoFired.current = true;
        lastAutoAt.current = Date.now();
        goodSince.current = Date.now();
        void captureRef.current(true);
        return;
      }
      setCountdown(left);
    }, 1000);

    return () => window.clearInterval(id);
  }, [settling]);

  useEffect(() => {
    /* When disarmed, forget the hold: a camera that comes back on should not
     * inherit a hold from before it was switched off. */
    const reset = () => {
      goodSince.current = null;
      autoFired.current = false;
      setPostureGood(false);
    };

    const id = window.setInterval(() => {
      if (!liveRef.current) {
        /*
         * Only a real disarm (camera off, import, auto-shoot switched off)
         * clears the hold. A capture in progress is still the same posture
         * being photographed, so its latch has to survive.
         */
        if (!busy && (goodSince.current !== null || autoFired.current)) reset();
        return;
      }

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
        // settle. A wobble cancels rather than shooting a wobble.
        // Losing the posture is also what re-arms auto-shoot: one photograph
        // per posture, then the visitor has to move and settle again. Without
        // that latch the studio fires every three seconds for as long as
        // somebody can stand still, which is the worst possible behaviour —
        // it looks like a bug, and the frames it produces are all identical.
        reset();
        return;
      }

      if (goodSince.current === null) {
        goodSince.current = Date.now();
        setPostureGood(true);
        return;
      }

      /*
       * This timer no longer takes the photograph.
       *
       * It used to fire the shutter itself on a 150ms settle. The count-in is
       * the only thing allowed to fire now — two paths that can both shoot is
       * how the studio came to take two photographs of one posture. The timer
       * keeps the hold (`goodSince`) and the re-arm logic, which is what the
       * count reads; the shutter belongs to the countdown.
       */
      if (autoFired.current) return;
    }, 150);

    return () => window.clearInterval(id);
    // Mounted once, on purpose: this timer must outlive every re-render to be
    // able to hold a posture for three seconds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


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
    // No "hold still" — the shutter is already firing. This is just the
    // reassurance that the posture registered at all.
    const t = setTimeout(() => setToast("Posture confirmed — taking it."), 300);
    return () => clearTimeout(t);
  }, [checklist.ready, hasFeed, uploaded]);

  /*
   * The frame is right: stop the lecture and take the photograph.
   *
   * This is the correction the owner asked for twice. Ada's script and the
   * auto-shoot were independent: she could still be eighty seconds into the
   * cue script while the posture had been good for a second, and every
   * correction the checklist wanted to make in that window was dropped because
   * she was already speaking. The shutter, meanwhile, waited on a checklist
   * that was waiting on her.
   *
   * Now readiness is the primary signal. It silences the script, and the
   * auto-shoot — which needs only one confirming tick and no speech at all —
   * fires. Nothing is waiting on anything it does not have to.
   */
  useEffect(() => {
    if (!checklist.ready || !hasFeed || uploaded) return;
    yieldScript.current?.();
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
    setToast("Working from your photo now — the camera is not being used.");
    void ada().speak("Got it. I'll work from your photograph rather than the camera, and seat your head on the gold guide myself.");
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
      downloadSingle(hi, `lumen-${spec.id}-${spec.name.toLowerCase().replace(/\s/g, "-")}-${variant}.jpg`, {
        widthPx: dims.w,
        heightPx: dims.h,
        dpi: dims.dpi,
        artist: "Lumen Portrait Studio, Lagos",
        description: `${spec.name} photograph — ${spec.widthMM}×${spec.heightMM} mm`,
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
      downloadPrintSheet(hi, { w: spec.widthMM, h: spec.heightMM }, copies, `${spec.name} · ${spec.widthMM}×${spec.heightMM} mm`);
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
     * The crown can still want to sit above the top edge — the sensor only has
     * so much room, and a visitor standing close cannot be framed with 23% of
     * clear space above them. Slide the whole guide down by the overflow
     * rather than clamping the top alone, which would quietly shrink the box
     * and stop it matching the crop.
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
      <div className="mx-auto w-full max-w-[92rem] px-5 py-6 md:px-8 lg:py-8 xl:px-10">
        {/* header + spec picker */}
        <div className="mb-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="display-lg text-[1.9rem] sm:text-[2.4rem]">Passport space</h1>
            </div>
            <div className="flex items-center gap-2">
              <EngineChip label="Face engine" state={engine.fd} onRetry={() => bootEngines()} />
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
            </div>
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

        </div>

        {/*
          The frame gets the room. The sidebar was 380px of a 92rem page
          competing with the only thing the visitor came to look at.
        */}
        {/*
              A narrow rail, because the stage is the product.

              The sidebar held Ada's whole script, a compliance dashboard and a
              framing console; all three are gone, so 320px was still two thirds
              page margin. 280px hands the frame back the width it needs to be
              the largest thing on the page.
            */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          {/* stage column */}
          <div className="space-y-4">
            <StudioStage
              frameRef={previewRef}
              videoRef={camera.videoRef}
              aspect={aspect}
              /*
               * One name, once. This read `${spec.name} · ${spec.name}` back when
               * `name` held a country and a document separately; with one format
               * it printed "Passport portrait · Passport portrait".
               */
              label={spec.name}
              sublabel={`${spec.widthMM} × ${spec.heightMM} mm`}
              overlay="passport"
              /*
               * The glass carries the picture and the gold guide, nothing else.
               * The crop in the canvas is already the exact crop that gets
               * exported, so the sensor chips, film speeds and corner marks were
               * only ever describing a camera the visitor never sees.
               */
              bare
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
                    ? "Ready"
                    : "Clean camera",
                tone: uploaded || postureGood ? "live" : "live",
              }}
            >
              {/*
                Ada's confirmation and the count-in, on the glass.
                Spoken words are gone the moment they are spoken and the right
                rail is a glance away from the face — so the confirmation that
                the posture landed sits where the visitor is already looking.
              */}
              {!uploaded && countdown !== null && countdown > 0 && (
                <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center" aria-hidden="true">
                  <div className="grid place-items-center gap-2.5">
                    <div
                      key={countdown}
                      className="grid h-24 w-24 place-items-center rounded-full border border-bone/30 bg-ink/55 text-[2.6rem] font-semibold tabular-nums text-bone shadow-lift backdrop-blur-sm animate-pulse-ring"
                    >
                      {countdown}
                    </div>
                    <p className="rounded-full bg-ink/70 px-3 py-1.5 text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-bone backdrop-blur-sm">
                      Hold still
                    </p>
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

            </div>


          </div>

          {/* right rail */}
          <div className="space-y-4">
            {/*
              Ada speaks; she does not print.

              The script was a caption track for a voice the visitor can hear,
              and a script beside a photograph is an instruction sheet. With the
              words gone she is a presence and a mute, and the only text on this
              side of the page is the result once there is one.
            */}
            <AdaCoach
              cues={cues}
              statusLine={statusLine}
              active={hasFeed}
              compact
              silent
              onEnabledChange={(on) => postureVoice.current?.setMuted(!on)}
              /*
               * Stable identity: an inline arrow here would re-run Ada's effect
               * on every render and swap the handle constantly.
               */
              onYield={handOffScript}
            />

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
                    <img src={captured.dataUrl} alt={`Captured ${spec.name} photograph`} className="mx-auto block h-auto max-h-[340px] w-auto" />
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

                  {/*
                    Two ways out, not five.

                    Five export buttons — upload file, print quality, 600 dpi
                    master, print sheet, and a paragraph about dpi metadata —
                    is a desktop publishing tool. A passport photograph has one
                    destination: the portal, which has its own pixel rules. The
                    laboratory file stays one click away for anyone printing,
                    and nothing else needs to be on screen.
                  */}
                  <div className="mt-3 space-y-2">
                    <button type="button" onClick={() => exportFrame("portal")} className="focus-ring flex w-full items-center justify-between rounded-xl bg-ink px-3.5 py-3 text-left text-[0.8125rem] font-semibold text-bone transition-colors hover:bg-ink-soft">
                      <span>Download for the portal</span>
                      <ArrowDown />
                    </button>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => exportFrame("print")} className="focus-ring flex-1 rounded-xl border border-line px-3 py-2 text-left text-[0.6875rem] font-medium text-ink-mute transition-colors hover:border-brass hover:text-ink">
                        Laboratory file
                        <span className="block text-[0.625rem] font-normal text-ink-mute/70">600 dpi</span>
                      </button>
                      <button type="button" onClick={() => exportSheet(sheetCapacity({ w: spec.widthMM, h: spec.heightMM }))} className="focus-ring flex-1 rounded-xl border border-line px-3 py-2 text-left text-[0.6875rem] font-medium text-ink-mute transition-colors hover:border-brass hover:text-ink">
                        Print sheet
                        <span className="block text-[0.625rem] font-normal text-ink-mute/70">{sheetCapacity({ w: spec.widthMM, h: spec.heightMM })} on 4×6</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-3 grid place-items-center rounded-xl border border-dashed border-line bg-bone/40 px-4 py-10 text-center">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" className="text-ink-mute/50" aria-hidden="true">
                    <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.2" />
                    <circle cx="9" cy="10" r="1.6" stroke="currentColor" strokeWidth="1.2" />
                    <path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                  </svg>
                  <p className="mt-2 text-[0.75rem] leading-relaxed text-ink-mute">
                    Your passport photograph appears here.
                  </p>
                </div>
              )}
            </div>

            {/*
              What the file is, one click away.

              This was a full panel of national regulations: a flag, six ruled
              rows and four bullets about guarantor endorsements and hat
              exemptions, permanently open beside someone holding a posture.
              With one format there is no country to compare, so what remains
              is the handful of facts worth knowing before the file is sent.
            */}
            <details className="group">
              <summary className="focus-ring flex cursor-pointer list-none items-center gap-2 rounded-xl px-1 py-1.5 text-[0.6875rem] font-medium text-ink-mute transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="transition-transform group-open:rotate-90">
                  <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {spec.name} — what it is
                <span className="ml-auto text-[0.625rem] text-ink-mute/60">{spec.widthMM}×{spec.heightMM} mm</span>
              </summary>
              <dl className="mt-2 space-y-1 px-1 text-[0.6875rem]">
                {[
                  ["Composition", "Head, neck and shoulders"],
                  ["Print size", `${spec.widthMM} × ${spec.heightMM} mm`],
                  ["Background", spec.backgroundLabel],
                  ["Expression", "Neutral, mouth closed"],
                  ["Eyewear", "None"],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line/50 pb-1 last:border-0">
                    <dt className="text-ink-mute">{k}</dt>
                    <dd className="text-right font-medium text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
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
