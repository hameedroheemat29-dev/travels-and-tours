/**
 * Moving portraits — short studio clips, recorded on the device.
 *
 * The same composited stage that produces a still is captured frame by frame
 * into a MediaRecorder. Because the stage already draws the backdrop, the
 * cut-out and the grade, the clip needs no post-processing: whatever the
 * visitor sees in the frame is what lands in the file.
 *
 * Everything here is defensive. MediaRecorder, captureStream and WebM support
 * vary wildly between browsers, so every capability is probed and the studio
 * falls back to recording the raw camera stream, or to stills, rather than
 * presenting a button that silently does nothing.
 */

export type VideoCodec = "video/webm;codecs=vp9" | "video/webm;codecs=vp8" | "video/webm" | "video/mp4";

export type RecorderSupport = {
  canvasCapture: boolean;
  mediaRecorder: boolean;
  codec: VideoCodec | null;
  /** true when the browser can record the canvas at all */
  canRecord: boolean;
  /** what the studio should say when it can't */
  reason?: string;
};

const CODECS: VideoCodec[] = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4",
];

let cached: RecorderSupport | null = null;

export function probeRecorder(): RecorderSupport {
  if (cached) return cached;

  const hasCanvasCapture =
    typeof HTMLCanvasElement !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function";
  const hasRecorder = typeof window !== "undefined" && typeof window.MediaRecorder === "function";

  let codec: VideoCodec | null = null;
  if (hasRecorder && typeof MediaRecorder.isTypeSupported === "function") {
    codec = CODECS.find((c) => {
      try {
        return MediaRecorder.isTypeSupported(c);
      } catch {
        return false;
      }
    }) ?? null;
  } else if (hasRecorder) {
    codec = "video/webm";
  }

  let reason: string | undefined;
  if (!hasCanvasCapture) reason = "This browser can't capture a canvas as video.";
  else if (!hasRecorder) reason = "This browser has no MediaRecorder, so clips can't be written.";
  else if (!codec) reason = "This browser can't encode WebM or MP4 on the device.";

  cached = {
    canvasCapture: hasCanvasCapture,
    mediaRecorder: hasRecorder,
    codec,
    canRecord: hasCanvasCapture && hasRecorder && !!codec,
    reason,
  };
  return cached;
}

export type ClipPreset = {
  id: string;
  name: string;
  /** length in seconds */
  seconds: number;
  /** human description of the movement */
  move: string;
  /** what Ada says while it films */
  direction: string;
};

export const clipPresets: ClipPreset[] = [
  {
    id: "breath",
    name: "The Breath",
    seconds: 5,
    move: "Stillness, one slow blink, a settling of the shoulders.",
    direction: "Settle your shoulders, breathe in, and let your eyes soften on the last beat.",
  },
  {
    id: "turn",
    name: "The Turn",
    seconds: 6,
    move: "A quarter turn away, then back to the lens.",
    direction: "Turn a quarter away from me, then come back and find the lens on the turn.",
  },
  {
    id: "smile",
    name: "The Arrival",
    seconds: 5,
    move: "Neutral, then a smile that reaches the eyes.",
    direction: "Stay neutral for two beats, then give me the smile you'd give someone you love.",
  },
  {
    id: "walk",
    name: "The Entrance",
    seconds: 8,
    move: "Two steps toward camera with a natural hand swing.",
    direction: "Walk toward me, two steps, easy arms, and stop on the mark.",
  },
  {
    id: "laugh",
    name: "The Laugh",
    seconds: 6,
    move: "A real laugh, caught mid-motion, head tipping back.",
    direction: "Think of the last thing that made you laugh properly. Let it happen.",
  },
  {
    id: "veil",
    name: "The Veil",
    seconds: 7,
    move: "Fabric or hair drawn across the frame, then released.",
    direction: "Lift the fabric, hold it at the edge of the frame, and let it fall on the count of three.",
  },
];

export type RecordOptions = {
  fps?: number;
  /** bits per second; ~6 Mbps holds up well for 1080p portrait */
  bitrate?: number;
  /** optional explicit duration, otherwise the studio's own timer stops it */
  onTick?: (elapsedMs: number) => void;
  /** fires once the recorder has fully flushed */
  onDone: (result: ClipResult) => void;
  onError?: (message: string) => void;
};

export type ClipResult = {
  blob: Blob;
  url: string;
  mimeType: string;
  durationMs: number;
  width: number;
  height: number;
  bytes: number;
};

export type ClipHandle = {
  stop: () => void;
  /** milliseconds actually recorded so far */
  elapsed: () => number;
  /** true once the recorder has started */
  live: boolean;
};

/**
 * Record a canvas that is already being painted by the render loop.
 *
 * We deliberately do **not** draw into the canvas here — the caller owns the
 * frame. `captureStream(fps)` asks the browser to sample it, and the recorder
 * encodes whatever lands between now and `stop()`.
 */
export function recordCanvas(
  canvas: HTMLCanvasElement,
  opts: RecordOptions,
): ClipHandle {
  const support = probeRecorder();
  if (!support.canRecord || !support.codec) {
    opts.onError?.(support.reason ?? "Recording is unavailable in this browser.");
    return { stop: () => {}, elapsed: () => 0, live: false };
  }

  const fps = opts.fps ?? 30;
  let stream: MediaStream;
  try {
    stream = canvas.captureStream(fps);
  } catch (err) {
    opts.onError?.(
      err instanceof Error ? err.message : "Couldn't capture the studio canvas.",
    );
    return { stop: () => {}, elapsed: () => 0, live: false };
  }

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: support.codec,
      videoBitsPerSecond: opts.bitrate ?? 6_000_000,
    });
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    opts.onError?.(
      err instanceof Error ? err.message : "Couldn't start the encoder.",
    );
    return { stop: () => {}, elapsed: () => 0, live: false };
  }

  const chunks: BlobPart[] = [];
  const startedAt = performance.now();
  let stopped = false;
  let timer: number | undefined;

  const cleanup = () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onerror = (e) => {
    cleanup();
    const msg =
      "error" in e && typeof e.error?.message === "string"
        ? e.error.message
        : "The encoder stopped unexpectedly.";
    opts.onError?.(msg);
  };

  recorder.onstop = () => {
    cleanup();
    const elapsed = performance.now() - startedAt;
    // The trailing frame can need a beat to flush; if nothing arrived we say so
    // instead of handing back an empty file.
    if (!chunks.length) {
      opts.onError?.("The recorder produced no data — try a shorter clip.");
      return;
    }
    const type = recorder.mimeType || support.codec || "video/webm";
    const blob = new Blob(chunks, { type });
    const result: ClipResult = {
      blob,
      url: URL.createObjectURL(blob),
      mimeType: type,
      durationMs: Math.round(elapsed),
      width: canvas.width,
      height: canvas.height,
      bytes: blob.size,
    };
    opts.onDone(result);
  };

  recorder.start(250);

  if (opts.onTick) {
    timer = window.setInterval(() => opts.onTick?.(performance.now() - startedAt), 100);
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        cleanup();
      }
    },
    elapsed: () => (stopped ? 0 : performance.now() - startedAt),
    live: true,
  };
}

/**
 * Seek every video element to a frame so mobile Safari paints a poster
 * instead of a black rectangle. Returns a cleanup for the listeners.
 */
export function primePoster(video: HTMLVideoElement, onReady?: () => void) {
  const seek = () => {
    try {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.min(0.1, video.duration * 0.1);
      }
    } catch {
      /* Safari can throw if metadata isn't ready yet */
    }
    onReady?.();
  };
  video.addEventListener("loadedmetadata", seek, { once: true });
  return () => video.removeEventListener("loadedmetadata", seek);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Extension and download name for a recorded blob. */
export function clipFilename(codec: string, label: string): string {
  const ext = codec.includes("mp4") ? "mp4" : "webm";
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `lumen-${slug || "clip"}.${ext}`;
}
