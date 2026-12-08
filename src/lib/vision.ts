/**
 * On-device vision layer.
 *
 *  • FaceDetection (MediaPipe)  → bounding box for head-height / centring checks
 *  • SelfieSegmentation (MediaPipe) → mask for clean backdrop replacement
 *  • Colour + light analysis → occasion classifier
 *
 * All models are self-hosted under /vendor/mediapipe and run locally in WASM.
 * Nothing is uploaded. If a model can't load (old browser, blocked WASM), the
 * studio degrades to heuristic framing and reports that in the UI.
 */

type MPResultsFD = {
  detections: Array<{ boundingBox: { xCenter: number; yCenter: number; width: number; height: number } }>;
};

export type FaceBox = {
  /** normalised centre */
  cx: number;
  cy: number;
  /** normalised width/height of the detected face box */
  w: number;
  h: number;
  /** derived: top of head (incl. hair) ~ box top, chin ~ box bottom */
  headTop: number;
  chin: number;
};

/**
 * Where the eyes sit inside MediaPipe's face box.
 *
 * This has to match HEAD_EYES_RATIO in `composite.ts`, which is what the crop
 * solver uses. They were 0.42 here and 0.40 there, and a 2% disagreement is
 * worth about 0.1 head-heights of chest — the difference between the frame
 * reaching the collarbone and stopping at it. vision.ts has no imports by
 * design (it is the WASM edge and must load before anything else), so the
 * value is duplicated rather than imported, and the framing suite asserts the
 * two agree.
 */
const HEAD_EYES_RATIO = 0.42;

export type FaceSnapshot = {
  faces: number;
  face: FaceBox | null;
  /** head height as a fraction of frame height */
  headFraction: number | null;
  /** eye line as a fraction from bottom of frame (approx) */
  eyeFromBottom: number | null;
  /** horizontal offset of face centre from frame centre, -1..1 */
  offsetX: number;
  /** vertical offset of face centre from the format's ideal centre, -1..1 */
  offsetY: number;
  /** roll estimate in degrees (from eye/shoulder geometry; 0 if unknown) */
  rollDeg: number;
};

export type LumaStats = {
  /** mean luma of the face region 0..1 */
  faceMean: number;
  /** std-dev of luma across the face 0..1 — low is flat/even light */
  faceSpread: number;
  /** mean luma of the background region 0..1 */
  bgMean: number;
  /** fraction of background pixels that are "hot" clipped highlights */
  bgClipping: number;
  /** dominant background colour */
  bgHex: string;
  /** how close the dominant bg colour is to neutral grey/white, 0..1 */
  bgNeutrality: number;
};

declare global {
  interface Window {
    FaceDetection?: new (cfg?: { locateFile?: (p: string) => string }) => {
      setOptions: (o: Record<string, unknown>) => void;
      onResults: (cb: (r: MPResultsFD) => void) => void;
      send: (i: { image: HTMLVideoElement | HTMLCanvasElement }) => Promise<void>;
      initialize: () => Promise<void>;
      close: () => Promise<void>;
    };
    SelfieSegmentation?: new (cfg?: { locateFile?: (p: string) => string }) => {
      setOptions: (o: Record<string, unknown>) => void;
      onResults: (cb: (r: { segmentationMask: CanvasImageSource }) => void) => void;
      send: (i: { image: HTMLVideoElement | HTMLCanvasElement }) => Promise<void>;
      initialize: () => Promise<void>;
      close: () => Promise<void>;
    };
  }
}

const FD_BASE = "/vendor/mediapipe/face_detection";
const SS_BASE = "/vendor/mediapipe/selfie_segmentation";

let fdScript: Promise<void> | null = null;
let ssScript: Promise<void> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-lumen="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") return resolve();
      if (existing.dataset.failed === "1") {
        // Retry with a fresh tag. Reusing the dead one would replay the same
        // error forever, so reloading could never recover.
        existing.remove();
      } else {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error(`Failed: ${src}`)));
        return;
      }
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    // No crossOrigin: the bundle is same-origin. Asking for CORS on a static
    // asset buys nothing and a stricter host can refuse the whole fetch.
    s.dataset.lumen = src;
    s.onload = () => {
      s.dataset.loaded = "1";
      resolve();
    };
    s.onerror = () => {
      s.dataset.failed = "1";
      reject(new Error(`Failed: ${src}`));
    };
    document.head.appendChild(s);
  });
}

/**
 * Forget a cached rejected script promise so the next init genuinely retries.
 * Each engine is several megabytes of WASM and a cold deploy can drop that
 * request once; without this the chip reads "failed" for the rest of the visit
 * with no way back.
 */
function clearScriptCache(kind: "fd" | "ss") {
  if (kind === "fd") fdScript = null;
  else ssScript = null;
}

export async function loadFaceDetection() {
  if (typeof window === "undefined") throw new Error("no window");
  if (!fdScript) fdScript = loadScript(`${FD_BASE}/face_detection.js`);
  await fdScript;
  if (!window.FaceDetection) throw new Error("FaceDetection unavailable");
  return window.FaceDetection;
}

export async function loadSelfieSegmentation() {
  if (typeof window === "undefined") throw new Error("no window");
  if (!ssScript) ssScript = loadScript(`${SS_BASE}/selfie_segmentation.js`);
  await ssScript;
  if (!window.SelfieSegmentation) throw new Error("SelfieSegmentation unavailable");
  return window.SelfieSegmentation;
}

/** ------------------------------------------------------------------ */
/** Face tracker: throttled detection with smoothed output               */
/** ------------------------------------------------------------------ */
export class FaceTracker {
  private det: InstanceType<NonNullable<Window["FaceDetection"]>> | null = null;
  private busy = false;
  private last: FaceSnapshot | null = null;
  private lastAt = 0;
  private intervalMs = 140;
  ready = false;
  failed = false;
  private smoothed: FaceSnapshot | null = null;

  async init() {
    // One retry. A dropped first request is common on a cold deployment and far
    // cheaper to absorb here than to hand the visitor a permanently dead chip.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.boot();
        this.ready = true;
        this.failed = false;
        return;
      } catch {
        this.ready = false;
        this.failed = true;
        this.det = null;
        clearScriptCache("fd");
      }
    }
  }

  private async boot() {
    const FD = await loadFaceDetection();
    this.det = new FD({
      locateFile: (file: string) => `${FD_BASE}/${file}`,
    });
    this.det.setOptions({ model: "short", selfieMode: false, minDetectionConfidence: 0.5 });
    this.det.onResults((res: MPResultsFD) => {
      const n = res.detections?.length ?? 0;
      const b = res.detections?.[0]?.boundingBox;
      if (!b) {
        this.smoothed = {
          faces: 0,
          face: null,
          headFraction: null,
          eyeFromBottom: null,
          offsetX: 0,
          offsetY: 0,
          rollDeg: 0,
        };
        this.last = this.smoothed;
        this.busy = false;
        return;
      }
      const face: FaceBox = {
        cx: b.xCenter + b.width / 2,
        cy: b.yCenter + b.height / 2,
        w: b.width,
        h: b.height,
        headTop: b.yCenter - b.height / 2,
        chin: b.yCenter + b.height / 2,
      };
      const headFraction = face.h;
      // MediaPipe's face box includes forehead & chin, not hair volume; eyes sit
      // HEAD_EYES_RATIO down the box, so the eye line from the bottom is:
      const eyeY = face.headTop + face.h * HEAD_EYES_RATIO;
      const eyeFromBottom = 1 - eyeY;
      const snap: FaceSnapshot = {
        faces: n,
        face,
        headFraction,
        eyeFromBottom,
        offsetX: face.cx - 0.5,
        offsetY: face.cy - 0.46,
        rollDeg: 0,
      };
      // exponential smoothing to keep the guide calm
      const s = this.smoothed;
      if (s && s.face) {
        const p = 0.32;
        const prev = s.face;
        this.smoothed = {
          faces: n,
          face: {
            ...face,
            cx: prev.cx + (face.cx - prev.cx) * p,
            cy: prev.cy + (face.cy - prev.cy) * p,
            w: prev.w + (face.w - prev.w) * p,
            h: prev.h + (face.h - prev.h) * p,
            headTop: prev.headTop + (face.headTop - prev.headTop) * p,
            chin: prev.chin + (face.chin - prev.chin) * p,
          },
          headFraction:
            (s.headFraction ?? headFraction) + (headFraction - (s.headFraction ?? headFraction)) * p,
          eyeFromBottom:
            (s.eyeFromBottom ?? eyeFromBottom) + (eyeFromBottom - (s.eyeFromBottom ?? eyeFromBottom)) * p,
          offsetX: s.offsetX + (snap.offsetX - s.offsetX) * p,
          offsetY: s.offsetY + (snap.offsetY - s.offsetY) * p,
          rollDeg: 0,
        };
        this.last = this.smoothed;
      } else {
        this.smoothed = snap;
        this.last = snap;
      }
      this.busy = false;
    });
    await this.det.initialize();
  }

  async tick(video: HTMLVideoElement | HTMLCanvasElement): Promise<FaceSnapshot | null> {
    if (!this.det || !this.ready) return this.last;
    const now = performance.now();
    if (this.busy || now - this.lastAt < this.intervalMs) return this.last;
    if (video instanceof HTMLVideoElement && video.readyState < 2) return this.last;
    this.lastAt = now;
    this.busy = true;
    try {
      await this.det.send({ image: video });
    } catch {
      this.busy = false;
    }
    return this.last;
  }

  async close() {
    try {
      await this.det?.close();
    } catch {
      /* noop */
    }
    this.det = null;
    this.ready = false;
  }
}

/** ------------------------------------------------------------------ */
/** Background segmentation with a cached mask at reduced resolution     */
/** ------------------------------------------------------------------ */
export class Masker {
  private seg: InstanceType<NonNullable<Window["SelfieSegmentation"]>> | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;
  private busy = false;
  private lastAt = 0;
  private intervalMs = 90;
  ready = false;
  failed = false;
  /** last mask as a small grayscale canvas, or null while empty */
  get mask() {
    return this.maskCanvas;
  }

  async init() {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.boot();
        this.ready = true;
        this.failed = false;
        return;
      } catch {
        this.ready = false;
        this.failed = true;
        this.seg = null;
        clearScriptCache("ss");
      }
    }
  }

  private async boot() {
    const SS = await loadSelfieSegmentation();
    this.seg = new SS({ locateFile: (f: string) => `${SS_BASE}/${f}` });
    this.seg.setOptions({ modelSelection: 1, selfieMode: false });
    this.seg.onResults((res) => {
      if (!this.maskCanvas) {
        this.maskCanvas = document.createElement("canvas");
        this.maskCanvas.width = 320;
        this.maskCanvas.height = 240;
      }
      const c = this.maskCanvas;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.clearRect(0, 0, c.width, c.height);
        /*
         * MediaPipe returns an OPAQUE mask: black field, white person. Its
         * alpha is 255 across the whole frame, so using it as a destination-in
         * matte cuts precisely nothing — the real room rides along into the
         * photograph.
         *
         * Re-express it as luminance-as-alpha. Only the alpha channel matters
         * downstream (destination-in reads nothing else), so we rewrite it from
         * the mask's brightness: opaque on the person, transparent in the room,
         * and partial on the soft edge — which is exactly what makes hair and
         * shoulders cut out naturally instead of like a paper doll.
         */
        ctx.drawImage(res.segmentationMask, 0, 0, c.width, c.height);
        const frame = ctx.getImageData(0, 0, c.width, c.height);
        const px = frame.data;
        for (let i = 0; i < px.length; i += 4) {
          // luminance of the mask sample becomes the matte's opacity
          px[i + 3] = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
          px[i] = px[i + 1] = px[i + 2] = 255;
        }
        ctx.putImageData(frame, 0, 0);
        ctx.restore();
      }
      this.busy = false;
    });
    await this.seg.initialize();
  }

  async tick(source: HTMLVideoElement | HTMLCanvasElement) {
    if (!this.seg || !this.ready || this.busy) return;
    const now = performance.now();
    if (now - this.lastAt < this.intervalMs) return;
    if (source instanceof HTMLVideoElement && source.readyState < 2) return;
    this.lastAt = now;
    this.busy = true;
    try {
      await this.seg.send({ image: source });
    } catch {
      this.busy = false;
    }
  }

  async close() {
    try {
      await this.seg?.close();
    } catch {
      /* noop */
    }
    this.seg = null;
    this.maskCanvas = null;
    this.ready = false;
  }
}

/** ------------------------------------------------------------------ */
/** Pixel analysis helpers                                              */
/** ------------------------------------------------------------------ */
function rgbToHsl(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0,
    s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}

export type PhotoAnalysis = {
  luma: LumaStats;
  palette: { hex: string; weight: number; hsl: { h: number; s: number; l: number } }[];
  /** 0..1 — how much fine detail (edge energy) is in the frame */
  detail: number;
  /** 0..1 — symmetry of the subject mass around the vertical centre */
  symmetry: number;
  /** average saturation 0..1 */
  vibrancy: number;
  /** 0..1 — 0 window-flat light, 1 hard directional */
  contrast: number;
  /** count of distinct hue clusters */
  hueClusters: number;
};

/**
 * Analyse a composited frame. The optional mask lets us separate subject
 * from backdrop so background analysis isn't polluted by skin tones.
 */
export function analyseFrame(
  src: HTMLCanvasElement,
  face: FaceBox | null,
  mask: HTMLCanvasElement | null,
): PhotoAnalysis {
  const W = 180;
  const H = Math.max(1, Math.round((src.height / src.width) * W));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  let data: Uint8ClampedArray;
  if (!ctx) {
    return {
      luma: { faceMean: 0.5, faceSpread: 0.1, bgMean: 0.5, bgClipping: 0, bgHex: "#ffffff", bgNeutrality: 1 },
      palette: [],
      detail: 0,
      symmetry: 0.5,
      vibrancy: 0.5,
      contrast: 0.2,
      hueClusters: 1,
    };
  }
  ctx.drawImage(src, 0, 0, W, H);
  data = ctx.getImageData(0, 0, W, H).data;

  // Mask scaled to the analysis grid
  let maskData: Uint8ClampedArray | null = null;
  if (mask) {
    const mc = document.createElement("canvas");
    mc.width = W;
    mc.height = H;
    const mctx = mc.getContext("2d", { willReadFrequently: true });
    if (mctx) {
      mctx.drawImage(mask, 0, 0, W, H);
      maskData = mctx.getImageData(0, 0, W, H).data;
    }
  }

  let faceSum = 0,
    faceSumSq = 0,
    faceN = 0;
  let bgSum = 0,
    bgN = 0,
    bgClip = 0;
  let satSum = 0;
  const bgR: number[] = [],
    bgG: number[] = [],
    bgB: number[] = [];
  const globalL: number[] = [];
  const hues: number[] = [];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      globalL.push(l);
      const hsl = rgbToHsl(r, g, b);
      satSum += hsl.s;
      if (hsl.s > 0.18) hues.push(hsl.h);

      const m = maskData ? maskData[i] / 255 : 1;
      const isSubject = m > 0.6;

      if (face) {
        const nx = x / W,
          ny = y / H;
        const inFace =
          nx > face.cx - face.w * 0.5 &&
          nx < face.cx + face.w * 0.5 &&
          ny > face.cy - face.h * 0.5 &&
          ny < face.cy + face.h * 0.5;
        if (inFace) {
          faceSum += l;
          faceSumSq += l * l;
          faceN++;
        }
      } else if (isSubject) {
        faceSum += l;
        faceSumSq += l * l;
        faceN++;
      }

      if (maskData && !isSubject) {
        bgSum += l;
        bgN++;
        if (l > 0.985) bgClip++;
        bgR.push(r);
        bgG.push(g);
        bgB.push(b);
      }
    }
  }

  // Background stats (use the frame edges when no mask is available)
  if (!maskData || bgN < 40) {
    bgR.length = 0;
    bgG.length = 0;
    bgB.length = 0;
    bgSum = 0;
    bgN = 0;
    bgClip = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const edge = x < W * 0.12 || x > W * 0.88 || y < H * 0.1 || y > H * 0.9;
        if (!edge) continue;
        const i = (y * W + x) * 4;
        const r = data[i],
          g = data[i + 1],
          b = data[i + 2];
        const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        bgSum += l;
        bgN++;
        if (l > 0.985) bgClip++;
        bgR.push(r);
        bgG.push(g);
        bgB.push(b);
      }
    }
  }

  const faceMean = faceN ? faceSum / faceN : 0.5;
  const faceVar = faceN ? Math.max(0, faceSumSq / faceN - faceMean * faceMean) : 0;
  const faceSpread = Math.sqrt(faceVar);
  const bgMean = bgN ? bgSum / bgN : 0.5;
  const bgClipping = bgN ? bgClip / bgN : 0;

  let bgHex = "#ffffff";
  let bgNeutrality = 1;
  if (bgR.length) {
    // mode-ish dominant colour via coarse quantisation
    const key = (r: number, g: number, b: number) => `${r >> 5}-${g >> 5}-${b >> 5}`;
    const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < bgR.length; i++) {
      const k = key(bgR[i], bgG[i], bgB[i]);
      const cur = buckets.get(k);
      if (cur) {
        cur.n++;
        cur.r += bgR[i];
        cur.g += bgG[i];
        cur.b += bgB[i];
      } else buckets.set(k, { n: 1, r: bgR[i], g: bgG[i], b: bgB[i] });
    }
    let best: { n: number; r: number; g: number; b: number } | undefined;
    buckets.forEach((v) => {
      if (!best || v.n > best.n) best = v;
    });
    if (best) {
      const r = Math.round(best.r / best.n);
      const g = Math.round(best.g / best.n);
      const b = Math.round(best.b / best.n);
      bgHex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b);
      bgNeutrality = mx === 0 ? 1 : 1 - (mx - mn) / mx;
    }
  }

  // Palette: coarse 4-bit quantisation, subject-weighted when a mask exists
  const pal = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4 * 3) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const k = `${r >> 4}-${g >> 4}-${b >> 4}`;
    const cur = pal.get(k);
    if (cur) {
      cur.n++;
      cur.r += r;
      cur.g += g;
      cur.b += b;
    } else pal.set(k, { n: 1, r, g, b });
  }
  const total = Math.max(1, Math.floor(data.length / (4 * 3)));
  const palette = [...pal.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 6)
    .map((v) => {
      const r = Math.round(v.r / v.n),
        g = Math.round(v.g / v.n),
        b = Math.round(v.b / v.n);
      return {
        hex: `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`,
        weight: v.n / total,
        hsl: rgbToHsl(r, g, b),
      };
    });

  // Edge energy (Sobel-lite on luma)
  let edge = 0;
  for (let y = 1; y < H - 1; y += 2) {
    for (let x = 1; x < W - 1; x += 2) {
      const i = y * W + x;
      const l = globalL[i];
      const dx = Math.abs(l - globalL[i + 1]);
      const dy = Math.abs(l - globalL[i + W]);
      edge += dx + dy;
    }
  }
  const samples = Math.floor(((H - 2) / 2) * ((W - 2) / 2));
  const detail = Math.min(1, (edge / Math.max(1, samples)) * 14);

  // Symmetry of luminance about the vertical axis
  let symDiff = 0,
    symN = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < Math.floor(W / 2); x += 2) {
      const a = globalL[y * W + x];
      const b = globalL[y * W + (W - 1 - x)];
      symDiff += Math.abs(a - b);
      symN++;
    }
  }
  const symmetry = symN ? Math.max(0, 1 - (symDiff / symN) * 3.2) : 0.5;

  const vibrancy = Math.min(1, satSum / Math.max(1, globalL.length));
  const meanL = globalL.reduce((a, b) => a + b, 0) / Math.max(1, globalL.length);
  const sdL = Math.sqrt(globalL.reduce((a, b) => a + (b - meanL) ** 2, 0) / Math.max(1, globalL.length));
  const contrast = Math.min(1, sdL * 3.4);

  // Hue clusters (30° buckets with meaningful mass)
  const hueBuckets = new Array(12).fill(0);
  for (const h of hues) hueBuckets[Math.floor(h / 30) % 12]++;
  const hueClusters = hueBuckets.filter((n) => n > hues.length * 0.06).length;

  return {
    luma: { faceMean, faceSpread, bgMean, bgClipping, bgHex, bgNeutrality },
    palette,
    detail,
    symmetry,
    vibrancy,
    contrast,
    hueClusters,
  };
}

/**
 * Fallback backdrop keying for browsers where the segmentation model cannot
 * load (old Safari, blocked WASM, very low memory). It assumes the subject is
 * near the centre of the frame and keys out the outer band using the sampled
 * corner colour. Not as clean as the model — but the studio stays usable.
 */
export function chromaKeyMask(
  frame: HTMLCanvasElement | HTMLVideoElement,
  outWidth = 320,
  outHeight = 240,
): HTMLCanvasElement | null {
  const w = outWidth;
  const h = outHeight;
  const src = document.createElement("canvas");
  src.width = w;
  src.height = h;
  const sctx = src.getContext("2d", { willReadFrequently: true });
  if (!sctx) return null;
  sctx.drawImage(frame, 0, 0, w, h);
  const img = sctx.getImageData(0, 0, w, h);
  const d = img.data;

  // sample the four corners for the backdrop colour
  const sample = (x: number, y: number) => {
    const i = (Math.round(y) * w + Math.round(x)) * 4;
    return [d[i], d[i + 1], d[i + 2]] as const;
  };
  const corners = [sample(2, 2), sample(w - 3, 2), sample(2, h - 3), sample(w - 3, h - 3)];
  const bg = [0, 1, 2].map((c) => corners.reduce((a, p) => a + p[c], 0) / corners.length);

  const mask = document.createElement("canvas");
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext("2d");
  if (!mctx) return null;
  const mimg = mctx.createImageData(w, h);
  const md = mimg.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dr = d[i] - bg[0];
      const dg = d[i + 1] - bg[1];
      const db = d[i + 2] - bg[2];
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      // centre-weighted: the subject is assumed to occupy the middle
      const nx = (x / w - 0.5) * 2;
      const ny = (y / h - 0.5) * 2;
      const radial = Math.sqrt(nx * nx * 0.8 + ny * ny * 0.9);
      const centreBias = Math.max(0, 1 - radial) * 40;
      const a = dist + centreBias > 52 ? 255 : 0;
      /*
       * The colour is irrelevant downstream — only alpha is read — and setting
       * it to 255 everywhere is what made this cut-out a no-op: the studio
       * composited the untouched room over the backdrop and called it a
       * backdrop. Alpha carries the decision instead: opaque subject,
       * transparent room.
       */
      md[i] = md[i + 1] = md[i + 2] = 255;
      md[i + 3] = a;
    }
  }
  mctx.putImageData(mimg, 0, 0);
  // soften the edge
  const smooth = mask.getContext("2d");
  if (smooth) {
    smooth.filter = "blur(4px)";
    smooth.drawImage(mask, 0, 0);
    smooth.filter = "none";
  }
  return mask;
}
