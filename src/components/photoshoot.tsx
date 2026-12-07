"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { backdrops, backdropsById } from "@/lib/backdrops";
import { useToast } from "@/lib/use-toast";
import { backdropCss } from "@/lib/paint";
import { cn } from "@/lib/classes";
import { renderFrame, composeCard, shootFraming, type Framing } from "@/lib/composite";
import { analyseFrame, FaceTracker, Masker, chromaKeyMask, type FaceSnapshot, type LumaStats, type PhotoAnalysis } from "@/lib/vision";
import { classify, type Classification } from "@/lib/classify";
import { occasions } from "@/lib/studio";
import { useCamera } from "@/lib/use-camera";
import { downloadPortrait, saveCapture } from "@/lib/print";
import { buildSocialCard, socialCaption } from "@/lib/social";
import {
  clipPresets,
  clipFilename,
  formatBytes,
  formatSeconds,
  probeRecorder,
  recordCanvas,
  type ClipHandle,
  type ClipResult,
  type RecorderSupport,
} from "@/lib/recorder";
import { ada } from "@/lib/voice";
import { shootCues } from "@/lib/cues";
import { shootCoach } from "@/lib/checklist";
import StudioStage from "./studio-stage";
import EngineChip, { type EngineState } from "./engine-chip";
import AdaCoach from "./ada-coach";

const aspectChoices = [
  { id: "4:5", label: "Editorial", ratio: 4 / 5 },
  { id: "1:1", label: "Square", ratio: 1 },
  { id: "3:4", label: "Classic", ratio: 3 / 4 },
  { id: "16:9", label: "Cinema", ratio: 16 / 9 },
];

type Shot = { id: string; dataUrl: string; classification: Classification; backdropName: string };
type Clip = ClipResult & { presetId: string; presetName: string; classification: Classification };

export default function PhotoShoot() {
  const camera = useCamera();
  const [backdropId, setBackdropId] = useState("ivory-sweep");
  const [aspectId, setAspectId] = useState("4:5");
  const [hint, setHint] = useState<string>("auto");
  const [zoom, setZoom] = useState(1);
  const [nudge, setNudge] = useState(0);
  const [face, setFace] = useState<FaceSnapshot | null>(null);
  const [luma, setLuma] = useState<LumaStats | null>(null);
  const [analysis, setAnalysis] = useState<PhotoAnalysis | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [shot, setShot] = useState<Shot | null>(null);
  const [recent, setRecent] = useState<Shot[]>([]);
  const { message: toast, show: setToast, clear: clearToast } = useToast();
  const [engine, setEngine] = useState<{ fd: EngineState; mask: EngineState }>({
    fd: "loading",
    mask: "loading",
  });
  const [uploaded, setUploaded] = useState<HTMLCanvasElement | null>(null);
  const [posing, setPosing] = useState<string | null>(null);
  const lastFrameRef = useRef<HTMLCanvasElement | null>(null);

  // ---- moving portraits
  const [mode, setMode] = useState<"still" | "motion">("still");
  const [presetId, setPresetId] = useState(clipPresets[0].id);
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [clip, setClip] = useState<Clip | null>(null);
  const [support, setSupport] = useState<RecorderSupport | null>(null);
  const handleRef = useRef<ClipHandle | null>(null);
  const clipTimer = useRef<number | undefined>(undefined);
  // Preview resolution. Resizing a canvas mid-capture throws away the stream's
  // frame size, so the render loop reads this instead of a constant.
  const renderWidthRef = useRef(900);
  /** true for the whole life of a take; resizing the canvas would kill the stream */
  const recordingRef = useRef(false);

  const trackerRef = useRef<FaceTracker | null>(null);
  const maskerRef = useRef<Masker | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const snapRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const fallbackMaskRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackAt = useRef(0);

  const backdrop = backdropsById[backdropId] ?? backdrops[0];
  const preset = clipPresets.find((p) => p.id === presetId) ?? clipPresets[0];
  const aspect = aspectChoices.find((a) => a.id === aspectId)?.ratio ?? 4 / 5;

  // Head-to-toe, not head-and-shoulders. The preset lives in composite.ts so
  // the two studios can never quietly drift back into the same crop.
  const framing: Framing = useMemo(
    () => ({ ...shootFraming, zoom, nudgeY: nudge }),
    [zoom, nudge],
  );

  // Where the head should sit in the finished frame. Mirrors the anchor maths in
  // computeGeometry (crown pinned to crownMargin) so the guide does not lie.
  const guide = useMemo(() => {
    const headTop = framing.crownMargin ?? 0.05;
    const headSpan = framing.headFraction;
    const chin = headTop + headSpan;
    return { headTop, chin, eye: headTop + headSpan * 0.42, radius: headSpan * 0.24 };
  }, [framing.crownMargin, framing.headFraction]);

  const shootBackdrops = useMemo(() => backdrops.filter((b) => b.group === "shoot"), []);

  // What the in-stage strip shows. Solid sets render as their flat colour,
  // painted sets as their gradient, so the chips read like actual swatches.
  const shootsForStrip = useMemo(
    () => shootBackdrops.map((b) => ({ id: b.id, name: b.name, swatch: backdropCss(b) })),
    [shootBackdrops],
  );
  const hasFeed = camera.status === "live" || !!uploaded;

  const bootEngines = useCallback((only?: "fd" | "mask") => {
    if (only !== "mask") {
      const t = trackerRef.current ?? new FaceTracker();
      trackerRef.current = t;
      setEngine((e) => ({ ...e, fd: "loading" }));
      t.init().then(() => setEngine((e) => ({ ...e, fd: t.ready ? "ready" : "failed" })));
    }
    if (only !== "fd") {
      const m = maskerRef.current ?? new Masker();
      maskerRef.current = m;
      setEngine((e) => ({ ...e, mask: "loading" }));
      m.init().then(() => setEngine((e) => ({ ...e, mask: m.ready ? "ready" : "failed" })));
    }
  }, []);

  useEffect(() => {
    bootEngines();
    return () => {
      trackerRef.current?.close();
      maskerRef.current?.close();
    };
  }, [bootEngines]);

  useEffect(() => {
    setSupport(probeRecorder());
  }, []);

  useEffect(
    () => () => {
      handleRef.current?.stop();
      if (clipTimer.current) window.clearInterval(clipTimer.current);
      if (clip?.url) URL.revokeObjectURL(clip.url);
    },
    [clip?.url],
  );

  const drawFrame = useCallback(async () => {
    const video = camera.videoRef.current;
    const out = previewRef.current;
    if (!out) return;
    const source = uploaded ?? video;
    if (!source) return;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;

    const snap = await trackerRef.current?.tick(source);
    if (snap) setFace(snap);
    await maskerRef.current?.tick(source);

    let mask = maskerRef.current?.ready ? maskerRef.current.mask : null;
    if (!mask && source) {
      const now = performance.now();
      if (now - fallbackAt.current > 700) {
        fallbackAt.current = now;
        fallbackMaskRef.current = chromaKeyMask(source);
      }
      mask = fallbackMaskRef.current;
    }
    const faceBox = trackerRef.current?.ready ? (snap ?? face) : null;

    const W = renderWidthRef.current;
    const H = Math.round(W / aspect);
    if (!recordingRef.current && (out.width !== W || out.height !== H)) {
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
        face: faceBox?.face ?? null,
        framing,
        grade: "camera",
      });
    }
  }, [aspect, backdrop, camera.videoRef, face, framing, uploaded]);

  useEffect(() => {
    if (camera.status !== "live" && !uploaded) return;
    let mounted = true;
    const loop = () => {
      if (!mounted) return;
      void drawFrame();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      mounted = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [camera.status, drawFrame, uploaded]);

  // periodic analysis for the live coach read-out
  const analyseTick = useCallback(() => {
    const out = previewRef.current;
    if (!out) return;
    const mask = maskerRef.current?.ready ? maskerRef.current.mask : null;
    const a = analyseFrame(out, trackerRef.current?.ready ? (face?.face ?? null) : null, mask);
    setAnalysis(a);
    setLuma(a.luma);
  }, [face]);

  useEffect(() => {
    const id = setInterval(analyseTick, 2500);
    return () => clearInterval(id);
  }, [analyseTick]);

  const coach = useMemo(() => shootCoach(face, luma), [face, luma]);

  const liveRead = useMemo(() => {
    if (!analysis) return null;
    return classify(analysis, {
      hint: hint === "auto" ? null : hint,
      people: face?.faces ?? 1,
      backdropId,
    });
  }, [analysis, hint, face, backdropId]);

  // ---- moving portraits ------------------------------------------------
  const classifyNow = useCallback((): Classification => {
    const out = previewRef.current;
    const analysisFrame = out
      ? analyseFrame(out, trackerRef.current?.ready ? (face?.face ?? null) : null, null)
      : null;
    const fallback: PhotoAnalysis = {
      luma: {
        faceMean: 0.55,
        faceSpread: 0.14,
        bgMean: 0.6,
        bgClipping: 0.02,
        bgHex: "#cfc3ae",
        bgNeutrality: 0.6,
      },
      palette: [],
      detail: 0.3,
      symmetry: 0.5,
      vibrancy: 0.35,
      contrast: 0.4,
      hueClusters: 3,
    };
    return classify(analysisFrame ?? fallback, {
      hint: hint === "auto" ? null : hint,
      people: face?.faces ?? 1,
      backdropId,
    });
  }, [backdropId, face, hint]);

  const stopRecording = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    recordingRef.current = false;
    setRecording(false);
    if (clipTimer.current) {
      window.clearInterval(clipTimer.current);
      clipTimer.current = undefined;
    }
    void ada().speak("Cut. That's the one.", { interrupt: true });
  }, []);

  const startRecording = useCallback(async () => {
    const out = previewRef.current;
    if (!out || !hasFeed) {
      setToast("Start the camera or load a photo before filming.");
      return;
    }
    if (recording) {
      stopRecording();
      return;
    }

    // Film at a fixed 1080-wide stage so the clip is sharp but encodable.
    // Order matters: set the target size, let the render loop paint a real
    // frame at that size, *then* open the stream. Assigning canvas.width
    // blanks the bitmap, so capturing straight away records a black opener.
    const W = 1080;
    const H = Math.round(W / aspect);
    renderWidthRef.current = W;
    recordingRef.current = true;
    if (out.width !== W || out.height !== H) {
      out.width = W;
      out.height = H;
    }

    setClip(null);
    setRecordMs(0);
    setRecording(true);
    setMode("motion");

    // Ada directs the take — she speaks before the first frame lands.
    void ada().speak(`${preset.direction} Rolling.`, { interrupt: true });

    const classification = classifyNow();

    // Paint one real frame so the stream opens on picture, not on black.
    try {
      await drawFrame();
    } catch {
      /* a failed paint shouldn't abort the take — captureStream retries */
    }
    await new Promise<void>((r) => requestAnimationFrame(() => r()));

    const handle = recordCanvas(out, {
      fps: 30,
      bitrate: 6_000_000,
      onTick: setRecordMs,
      onDone: (res) => {
        // The recorder has the frames it needs; drop back to the cheap preview.
        recordingRef.current = false;
        renderWidthRef.current = 900;
        setClip({ ...res, presetId: preset.id, presetName: preset.name, classification });
        setRecording(false);
        setRecordMs(0);
        void saveCapture({
          id: `clip-${Date.now()}`,
          mode: "clip",
          label: preset.name,
          dataUrl: "",
          createdAt: Date.now(),
          blob: res.blob,
          mimeType: res.mimeType,
          meta: {
            seconds: Number((res.durationMs / 1000).toFixed(1)),
            occasion: classification.occasion.name,
            backdrop: backdrop.name,
            bytes: res.bytes,
          },
        });
      },
      onError: (msg) => {
        setToast(msg);
        recordingRef.current = false;
        setRecording(false);
        setRecordMs(0);
        renderWidthRef.current = 900;
      },
    });
    handleRef.current = handle;

    if (!handle.live) {
      recordingRef.current = false;
      setRecording(false);
      return;
    }

    // Studio safety: never let a take run past the preset length plus a beat.
    const capMs = (preset.seconds + 1) * 1000;
    clipTimer.current = window.setInterval(() => {
      if (handle.elapsed() >= capMs) stopRecording();
    }, 200);
  }, [aspect, backdrop.name, classifyNow, drawFrame, hasFeed, preset, recording, stopRecording]);

  const downloadClip = useCallback(() => {
    if (!clip) return;
    const a = document.createElement("a");
    a.href = clip.url;
    a.download = clipFilename(clip.mimeType, clip.presetName);
    a.click();
    setToast("Clip downloaded.");
  }, [clip]);

  const takeShot = useCallback(async () => {
    const out = previewRef.current;
    if (!out) return;
    setFlashKey((k) => k + 1);

    // Render a clean, larger pass into its own buffer. The preview canvas is
    // owned by the render loop — painting into it here would make the two
    // fight and flicker.
    const source = uploaded ?? camera.videoRef.current;
    let frame = out;
    if (source) {
      const hi = document.createElement("canvas");
      hi.width = 1600;
      hi.height = Math.round(1600 / aspect);
      const hctx = hi.getContext("2d");
      if (hctx) {
        renderFrame({
          ctx: hctx,
          w: hi.width,
          h: hi.height,
          video: source,
          backdrop,
          mask: maskerRef.current?.ready ? maskerRef.current.mask : null,
          face: face?.face ?? null,
          framing,
          grade: "film",
          card: { inset: Math.round(hi.width * 0.045) },
        });
        frame = hi;
      }
    }

    const mask = maskerRef.current?.ready ? maskerRef.current.mask : null;
    const a = analyseFrame(frame, trackerRef.current?.ready ? (face?.face ?? null) : null, mask);
    const result = classify(a, {
      hint: hint === "auto" ? null : hint,
      people: face?.faces ?? 1,
      backdropId,
    });
    const card = composeCard(frame, {
      title: result.occasion.name,
      subtitle: `${backdrop.name} · ${Math.round(result.confidence * 100)}% match`,
      accent: result.occasion.accent,
    });
    const dataUrl = card.toDataURL("image/jpeg", 0.92);
    const next: Shot = { id: `s-${Date.now()}`, dataUrl, classification: result, backdropName: backdrop.name };
    lastFrameRef.current = card;
    setShot(next);
    setRecent((r) => [next, ...r].slice(0, 4));
    setAnalysis(a);

    void saveCapture({
      id: next.id,
      mode: "shoot",
      label: result.occasion.name,
      dataUrl: card.toDataURL("image/jpeg", 0.7),
      createdAt: Date.now(),
      meta: { backdrop: backdrop.name, confidence: Math.round(result.confidence * 100) },
    });

    const v = ada();
    if (v.enabled) {
      void v.speak(
        `That frame reads as ${result.occasion.name.toLowerCase()}, ${Math.round(result.confidence * 100)} percent match. ${result.occasion.signature}.`,
      );
    }
  }, [aspect, backdrop, backdrop.name, backdropId, camera.videoRef, face, framing, hint, uploaded]);

  const downloadSocial = useCallback(() => {
    const frame = lastFrameRef.current;
    if (!frame || !shot) {
      setToast("Shoot a frame first — the card is built from your capture.");
      return;
    }
    const card = buildSocialCard(frame, {
      occasion: shot.classification.occasion.name,
      kicker: shot.classification.occasion.kicker,
      backdrop: shot.backdropName,
      confidence: shot.classification.confidence,
      accent: shot.classification.occasion.accent,
      place: "Lagos",
      signature: shot.classification.occasion.signature,
    });
    const a = document.createElement("a");
    a.href = card.toDataURL("image/jpeg", 0.94);
    a.download = `lumen-${shot.classification.occasion.id}-card.jpg`;
    a.click();
    setToast("Studio card downloaded — 1600 px, ready to post or print.");
  }, [shot]);

  const copyCaption = useCallback(async () => {
    if (!shot) return;
    const text = socialCaption({
      occasion: shot.classification.occasion.name,
      kicker: shot.classification.occasion.kicker,
      backdrop: shot.backdropName,
      confidence: shot.classification.confidence,
      accent: shot.classification.occasion.accent,
      place: "Lagos",
      signature: shot.classification.occasion.signature,
    });
    try {
      await navigator.clipboard.writeText(text);
      setToast("Caption copied to your clipboard.");
    } catch {
      setToast(text);
    }
  }, [shot]);

  const onImport = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setToast("That file isn't an image.");
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    // Decode must succeed before anything downstream trusts img.width. The
    // previous version caught the error and kept going, so a corrupt file
    // produced a blank canvas and then overwrote the error with "Imported".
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
      URL.revokeObjectURL(url);
      setToast("That image couldn't be read. Try a JPG or PNG.");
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
    setToast("Imported. Shoot the frame or let Ada pose you.");
  }, []);

  const cues = useMemo(() => {
    const occ = occasions.find((o) => o.id === (hint === "auto" ? liveRead?.occasion.id : hint)) ?? occasions[0];
    return shootCues(occ.name);
  }, [hint, liveRead]);

  return (
    <div className="bg-bone">
      <div className="border-b border-line bg-paper/70 pt-[72px]">
        <div className="container-x flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-2 text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-ink-mute">
            <Link href="/" className="transition-colors hover:text-ink">Studio</Link>
            <span aria-hidden="true">/</span>
            <span className="text-ink">Photo shoot</span>
          </div>
          <div className="flex items-center gap-2">
            <EngineChip label="Subject engine" state={engine.fd} onRetry={() => bootEngines("fd")} />
            <EngineChip label="Set builder" state={engine.mask} onRetry={() => bootEngines("mask")} />
            <span className="hidden text-[0.5625rem] font-medium uppercase tracking-[0.14em] text-ink-mute sm:inline">on-device · nothing uploaded</span>
          </div>
        </div>
      </div>

      <div className="container-x py-6 lg:py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="display-lg text-[1.9rem] sm:text-[2.4rem]">Photo shoot</h1>
            <p className="mt-1 max-w-[38rem] text-[0.875rem] leading-relaxed text-ink-mute">
              Choose a set, let Ada pose you, then shoot a still or film a moving portrait. Either way the studio reads the frame and tells you what it reads as — wedding, birthday, corporate, milestone, family, naming, everyday or editorial.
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

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_400px]">
          {/* stage column */}
          <div className="space-y-4">
            <StudioStage
              frameRef={previewRef}
              videoRef={camera.videoRef}
              aspect={aspect}
              label={backdrop.name}
              sublabel={`${aspectId} · ${backdrop.kind === "solid" ? "flat set" : "painted set"}`}
              overlay="fullbody"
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
              statusChip={{ label: engine.mask === "ready" ? "Set live" : "Setting up", tone: engine.mask === "ready" ? "live" : "loading" }}
              qualityLabel="LIVE"
              lowResHint={camera.status === "live" && !camera.sharp}
              backdrops={{
                items: shootsForStrip,
                activeId: backdropId,
                onPick: setBackdropId,
              }}
            >
              
            </StudioStage>

            {/* shoot bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-paper p-3 shadow-soft">
              <div className="flex items-center gap-0.5 rounded-full bg-bone p-0.5" role="tablist" aria-label="Capture mode">
                {([
                  { id: "still", label: "Stills" },
                  { id: "motion", label: "Moving" },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={mode === m.id}
                    onClick={() => setMode(m.id)}
                    disabled={recording || (m.id === "motion" && support?.canRecord === false)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-[0.6875rem] font-semibold transition-colors disabled:opacity-40",
                      mode === m.id ? "bg-ink text-bone" : "text-ink-mute hover:text-ink",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {mode === "still" ? (
                <button
                  type="button"
                  onClick={() => void takeShot()}
                  className="focus-ring group inline-flex items-center gap-2.5 rounded-full bg-ink px-5 py-3 text-[0.8125rem] font-semibold text-bone transition-colors hover:bg-ink-soft"
                >
                  <span className="relative grid h-4 w-4 place-items-center rounded-full border-2 border-bone">
                    <span className="h-2 w-2 rounded-full bg-bone transition-transform group-hover:scale-125" />
                  </span>
                  Shoot
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  disabled={!hasFeed || support?.canRecord === false}
                  aria-live="polite"
                  className={cn(
                    "focus-ring inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-[0.8125rem] font-semibold transition-colors disabled:opacity-40",
                    recording ? "bg-ember text-bone hover:bg-ember/90" : "bg-ink text-bone hover:bg-ink-soft",
                  )}
                >
                  <span
                    className={cn(
                      "inline-block bg-bone transition-all",
                      recording ? "h-3 w-3 rounded-[2px]" : "h-2.5 w-2.5 rounded-full",
                    )}
                    aria-hidden="true"
                  />
                  {recording ? `Stop · ${formatSeconds(recordMs)}` : `Record · ${preset.seconds}s`}
                </button>
              )}

              <div className="flex items-center gap-1 rounded-full border border-line p-0.5">
                {aspectChoices.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAspectId(a.id)}
                    disabled={recording}
                    aria-pressed={aspectId === a.id}
                    className={cn(
                      "rounded-full px-2.5 py-1.5 text-[0.6875rem] font-medium transition-colors disabled:opacity-40",
                      aspectId === a.id ? "bg-ink text-bone" : "text-ink-mute hover:text-ink",
                    )}
                  >
                    {a.label}
                  </button>
                ))}
              </div>

              {camera.hasMultiple && (
                <button type="button" onClick={() => void camera.switchCamera()} className="focus-ring rounded-full border border-line px-3.5 py-2.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-brass hover:text-brass-deep">
                  Switch lens
                </button>
              )}

              <div className="ml-auto flex items-center gap-3 pr-1 text-[0.6875rem] text-ink-mute">
                <label className="hidden items-center gap-2 sm:flex">
                  Zoom
                  <input type="range" min={0.7} max={1.5} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="lm-range w-20" aria-label="Zoom" />
                </label>
                <label className="hidden items-center gap-2 md:flex">
                  Nudge
                  <input type="range" min={-1} max={1} step={0.02} value={nudge} onChange={(e) => setNudge(Number(e.target.value))} className="lm-range w-16" aria-label="Vertical nudge" />
                </label>
              </div>
            </div>

            {/* backdrop shelf */}
            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-[0.8125rem] font-semibold">The set shelf</h3>
                <p className="text-[0.6875rem] text-ink-mute">{shootBackdrops.length} sets · painted live in the browser</p>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                {shootBackdrops.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBackdropId(b.id)}
                    aria-pressed={backdropId === b.id}
                    className={cn(
                      "focus-ring group relative overflow-hidden rounded-xl border p-0 text-left transition-all",
                      backdropId === b.id ? "border-ink ring-1 ring-ink/10" : "border-line hover:border-brass/60",
                    )}
                    title={b.note}
                  >
                    {b.plate ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={b.plate} alt="" className="block h-14 w-full object-cover" />
                    ) : (
                      <span className="block h-14 w-full" style={{ background: backdropCss(b) }} aria-hidden="true" />
                    )}
                    <span className="block px-2 py-1.5">
                      <span className="block truncate text-[0.6875rem] font-medium leading-tight">{b.name}</span>
                    </span>
                    {backdropId === b.id && (
                      <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-ink text-bone">
                        <svg width="8" height="8" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                          <path d="m2.5 6.2 2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* right rail */}
          <div className="space-y-4">
            <AdaCoach cues={cues} active={camera.status === "live"} statusLine={coach[0] ? coach[0].value : undefined} />

            {/* occasion brief */}
            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <h3 className="text-[0.8125rem] font-semibold">What are we shooting?</h3>
              <p className="mt-0.5 text-[0.6875rem] text-ink-mute">A brief biases the coaching and the classifier. Or leave it on auto and let the frame decide.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setHint("auto")}
                  aria-pressed={hint === "auto"}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[0.6875rem] font-medium transition-colors",
                    hint === "auto" ? "border-ink bg-ink text-bone" : "border-line text-ink-mute hover:border-brass hover:text-ink",
                  )}
                >
                  Auto-detect
                </button>
                {occasions.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setHint(o.id)}
                    aria-pressed={hint === o.id}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[0.6875rem] font-medium transition-colors",
                      hint === o.id ? "border-ink bg-ink text-bone" : "border-line text-ink-mute hover:border-brass hover:text-ink",
                    )}
                  >
                    {o.name}
                  </button>
                ))}
              </div>
              {hint !== "auto" && (
                <div className="mt-3 rounded-xl border border-line bg-bone/60 p-3">
                  {(() => {
                    const o = occasions.find((x) => x.id === hint)!;
                    return (
                      <>
                        <div className="flex items-center justify-between">
                          <p className="text-[0.75rem] font-semibold">{o.kicker}</p>
                          <button
                            type="button"
                            onClick={() => setPosing(posing === o.id ? null : o.id)}
                            className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-brass-deep underline decoration-brass/40 underline-offset-4"
                          >
                            {posing === o.id ? "Hide" : "Pose card"}
                          </button>
                        </div>
                        <p className="mt-1 text-[0.75rem] leading-relaxed text-ink-mute">{o.blurb}</p>
                        <p className="mt-2 text-[0.625rem] uppercase tracking-[0.1em] text-ink-mute">
                          Wear: <span className="text-ink">{o.dress}</span>
                        </p>
                        {posing === o.id && (
                          <ol className="mt-2 space-y-1 border-t border-line pt-2">
                            {o.poses.map((p, i) => (
                              <li key={p} className="flex gap-2 text-[0.75rem] leading-snug text-ink-mute">
                                <span className="text-[0.625rem] font-semibold text-brass-deep">{String(i + 1).padStart(2, "0")}</span>
                                {p}
                              </li>
                            ))}
                          </ol>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* live read */}
            <div className="rounded-2xl border border-line bg-paper p-4 shadow-soft">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[0.8125rem] font-semibold">Live read</h3>
                  <p className="mt-0.5 text-[0.6875rem] text-ink-mute">What the frame is saying right now</p>
                </div>
                {analysis && (
                  <span className="rounded-full bg-bone px-2 py-1 text-[0.5625rem] font-semibold uppercase tracking-[0.1em] text-ink-mute">
                    {(analysis.vibrancy * 100).toFixed(0)}% vibrancy
                  </span>
                )}
              </div>
              {liveRead ? (
                <>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <p className="font-display text-[1.35rem] leading-none">{liveRead.occasion.name}</p>
                    <p className="text-[0.75rem] font-semibold tabular-nums text-sage">{Math.round(liveRead.confidence * 100)}%</p>
                  </div>
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-line/70">
                    <div className="h-full rounded-full bg-sage transition-all duration-700" style={{ width: `${liveRead.confidence * 100}%` }} />
                  </div>
                  <p className="mt-2 text-[0.75rem] leading-relaxed text-ink-mute">{liveRead.summary}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {liveRead.tags.map((t) => (
                      <span key={t} className="rounded-full bg-bone px-2 py-0.5 text-[0.5625rem] font-medium uppercase tracking-[0.08em] text-ink-mute">{t}</span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-3 text-[0.75rem] text-ink-mute">Open the lens and the studio will start reading the frame.</p>
              )}
              <dl className="mt-3 grid grid-cols-2 gap-2">
                {coach.slice(0, 4).map((c) => (
                  <div key={c.label} className="rounded-lg border border-line/70 bg-bone/40 px-2 py-1.5">
                    <dt className="text-[0.5625rem] uppercase tracking-[0.1em] text-ink-mute">{c.label}</dt>
                    <dd className={cn("text-[0.6875rem] font-medium", c.state === "pass" ? "text-ink" : "text-brass-deep")}>{c.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* moving portraits — preset + player */}
            {mode === "motion" && (
              <div className="overflow-hidden rounded-2xl border border-line bg-paper shadow-soft">
                <div className="flex items-start justify-between gap-2 border-b border-line bg-bone/50 px-4 py-3">
                  <div>
                    <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-brass-deep">Moving portrait</p>
                    <h3 className="mt-1 font-display text-[1.25rem] leading-none">{preset.name}</h3>
                  </div>
                  <span className="shrink-0 rounded-full border border-line bg-paper px-2 py-1 text-[0.5625rem] font-semibold tabular-nums text-ink-mute">
                    {preset.seconds}s
                  </span>
                </div>

                <div className="p-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {clipPresets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (recording) return;
                          setPresetId(p.id);
                        }}
                        disabled={recording}
                        aria-pressed={presetId === p.id}
                        className={cn(
                          "focus-ring rounded-lg border px-2 py-2 text-left text-[0.6875rem] font-medium leading-tight transition-colors disabled:opacity-40",
                          presetId === p.id
                            ? "border-brass bg-brass/10 text-ink"
                            : "border-line text-ink-mute hover:border-brass/50 hover:text-ink",
                        )}
                      >
                        {p.name}
                        <span className="mt-0.5 block text-[0.5625rem] font-normal tabular-nums opacity-70">{p.seconds}s</span>
                      </button>
                    ))}
                  </div>

                  <p className="mt-3 border-l-2 border-brass/40 pl-2.5 font-display text-[0.8125rem] italic leading-snug text-ink-mute">
                    &ldquo;{preset.direction}&rdquo;
                  </p>
                  <p className="mt-1.5 pl-3 text-[0.6875rem] leading-relaxed text-ink-mute">{preset.move}</p>

                  {recording && (
                    <div className="mt-3">
                      <div className="h-1 w-full overflow-hidden rounded-full bg-line/70">
                        <div
                          className="h-full rounded-full bg-ember transition-[width] duration-150"
                          style={{ width: `${Math.min(100, (recordMs / (preset.seconds * 1000)) * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1.5 flex items-center gap-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-ember">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ember" />
                        Recording · {formatSeconds(recordMs)} / {preset.seconds}s
                      </p>
                    </div>
                  )}

                  {support?.canRecord === false && (
                    <p className="mt-3 rounded-lg bg-bone px-2.5 py-2 text-[0.6875rem] leading-relaxed text-ink-mute">
                      {support.reason} You can still take stills.
                    </p>
                  )}
                </div>

                {clip && (
                  <div className="border-t border-line">
                    <video
                      src={clip.url}
                      controls
                      loop
                      muted
                      playsInline
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        try {
                          v.currentTime = Math.min(0.1, (v.duration || 1) * 0.1);
                        } catch {
                          /* metadata not ready */
                        }
                      }}
                      className="block aspect-[4/5] w-full bg-ink object-cover"
                    />
                    <div className="space-y-2.5 p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="font-display text-[1.25rem] leading-none">{clip.classification.occasion.name}</h4>
                        <p className="text-[0.75rem] font-semibold tabular-nums text-sage">
                          {Math.round(clip.classification.confidence * 100)}%
                        </p>
                      </div>
                      <dl className="grid grid-cols-3 gap-2 border-y border-line py-2">
                        {[
                          ["Length", formatSeconds(clip.durationMs)],
                          ["File", formatBytes(clip.bytes)],
                          ["Format", clip.mimeType.includes("mp4") ? "MP4" : "WebM"],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt className="text-[0.5625rem] uppercase tracking-[0.1em] text-ink-mute">{k}</dt>
                            <dd className="text-[0.75rem] font-semibold tabular-nums">{v}</dd>
                          </div>
                        ))}
                      </dl>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={downloadClip}
                          className="focus-ring flex items-center justify-between rounded-xl bg-ink px-3.5 py-2.5 text-left text-[0.75rem] font-semibold text-bone transition-colors hover:bg-ink-soft"
                        >
                          Download
                          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 2v8m0 0L4 7m3 3 3-3M2 12h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setClip(null);
                            setMode("motion");
                          }}
                          className="focus-ring rounded-xl border border-line px-3 py-2.5 text-[0.75rem] font-medium transition-colors hover:border-brass"
                        >
                          Another take
                        </button>
                      </div>
                      <p className="text-[0.625rem] leading-relaxed text-ink-mute">
                        Saved to your archive · {clip.presetName} on {backdrop.name}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* result */}
            {shot ? (
              <div className="overflow-hidden rounded-2xl border border-line bg-paper shadow-soft">
                <div className="border-b border-line bg-bone/50 px-4 py-3">
                  <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-brass-deep">Classified</p>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-[1.5rem] leading-none">{shot.classification.occasion.name}</h3>
                    <p className="text-[0.75rem] font-semibold tabular-nums text-sage">{Math.round(shot.classification.confidence * 100)}%</p>
                  </div>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot.dataUrl} alt={`${shot.classification.occasion.name} portrait`} className="block h-auto w-full" />
                <div className="space-y-3 p-4">
                  <p className="text-[0.75rem] leading-relaxed text-ink-mute">{shot.classification.summary}</p>
                  <details className="group">
                    <summary className="cursor-pointer list-none text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-brass-deep">
                      Signals that decided it
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {shot.classification.signals.map((s) => (
                        <li key={s.label} className="flex items-center gap-2">
                          <span className="w-[9.5rem] shrink-0 text-[0.6875rem] text-ink-mute">{s.label}</span>
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-line/70">
                            <span className="block h-full rounded-full bg-brass" style={{ width: `${Math.round(s.value * 100)}%` }} />
                          </span>
                          <span className="w-8 text-right text-[0.625rem] tabular-nums text-ink-mute">{Math.round(s.value * 100)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                  {shot.classification.runnerUp && (
                    <p className="rounded-lg bg-bone px-3 py-2 text-[0.6875rem] leading-snug text-ink-mute">
                      Runner-up: <span className="font-medium text-ink">{shot.classification.runnerUp.name}</span> at {Math.round(shot.classification.runnerUpConfidence * 100)}%.
                      {" "}A wardrobe or backdrop change would tip it.
                    </p>
                  )}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        const frame = lastFrameRef.current;
                        if (!frame) {
                          setToast("Re-take the frame to download it.");
                          return;
                        }
                        downloadPortrait(frame, `lumen-${shot.classification.occasion.id}-portrait.jpg`, 2400);
                        setToast("Portrait downloaded — long edge 2400 px, 300 dpi.");
                      }}
                      className="focus-ring flex w-full items-center justify-between rounded-xl bg-ink px-3.5 py-2.5 text-left text-[0.75rem] font-semibold text-bone transition-colors hover:bg-ink-soft"
                    >
                      <span>Download portrait <span className="font-normal text-bone/60">— 2400 px</span></span>
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 2v8m0 0L4 7m3 3 3-3M2 12h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={downloadSocial}
                        className="focus-ring rounded-xl border border-line px-3 py-2.5 text-left text-[0.75rem] font-medium transition-colors hover:border-brass"
                      >
                        Studio card
                        <span className="block text-[0.625rem] font-normal text-ink-mute">Branded, 1600 px</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyCaption()}
                        className="focus-ring rounded-xl border border-line px-3 py-2.5 text-left text-[0.75rem] font-medium transition-colors hover:border-brass"
                      >
                        Copy caption
                        <span className="block text-[0.625rem] font-normal text-ink-mute">Ready for social</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShot(null)}
                      className="focus-ring w-full rounded-xl px-3 py-2 text-[0.6875rem] font-medium text-ink-mute transition-colors hover:text-ink"
                    >
                      Keep shooting
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-line bg-paper/60 p-5 text-center">
                <p className="font-display text-[1.15rem] leading-tight">Nothing shot yet</p>
                <p className="mt-1 text-[0.75rem] leading-relaxed text-ink-mute">
                  Take a frame and the studio will name the occasion, score the match, and give you the signals behind its decision.
                </p>
              </div>
            )}

            {recent.length > 1 && (
              <div className="rounded-2xl border border-line bg-paper p-3 shadow-soft">
                <p className="px-1 text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-ink-mute">Contact sheet</p>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {recent.map((r) => (
                    <button key={r.id} type="button" onClick={() => setShot(r)} className="focus-ring group relative overflow-hidden rounded-md border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.dataUrl} alt="" className="block aspect-square h-full w-full object-cover transition-transform group-hover:scale-105" />
                      <span className="absolute inset-x-0 bottom-0 bg-ink/60 px-1 py-0.5 text-[0.5rem] font-medium text-bone">{r.classification.occasion.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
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
