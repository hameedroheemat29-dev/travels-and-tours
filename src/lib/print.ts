import { setJpegDpi, writeExif } from "./exif";

export type ExportOptions = {
  widthPx: number;
  heightPx: number;
  dpi: number;
  artist: string;
  description: string;
};

function download(canvas: HTMLCanvasElement, filename: string, dpi: number, exif?: { artist: string; description: string }) {
  let url = canvas.toDataURL("image/jpeg", 0.94);
  if (exif) {
    url = writeExif(url, exif);
  }
  url = setJpegDpi(url, dpi);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadSingle(source: HTMLCanvasElement, filename: string, opts: ExportOptions) {
  const out = document.createElement("canvas");
  out.width = opts.widthPx;
  out.height = opts.heightPx;
  const ctx = out.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, out.width, out.height);
  download(out, filename, opts.dpi, { artist: opts.artist, description: opts.description });
}

/** Headshot / portrait export at print resolution. */
export function downloadPortrait(source: HTMLCanvasElement, filename: string, longEdge = 2400) {
  const ratio = source.width / source.height;
  const w = ratio >= 1 ? longEdge : Math.round(longEdge * ratio);
  const h = ratio >= 1 ? Math.round(longEdge / ratio) : longEdge;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  download(out, filename, 300, {
    artist: "Lumen Portrait Studio, Lagos",
    description: "Portrait session — Lumen Studio",
  });
}

/**
 * Build a 4 × 6 inch print sheet. Copies are laid out at true millimetre
 * scale with cut marks and a 6 mm gutter, then exported at 300 dpi so a lab
 * can print it 1:1.
 */
export function buildPrintSheet(
  photo: HTMLCanvasElement,
  photoMM: { w: number; h: number },
  sheet: { wMM: number; hMM: number; copies: number },
  opts: { label: string; dpi?: number; bleedMM?: number },
): HTMLCanvasElement {
  const dpi = opts.dpi ?? 300;
  const pxPerMM = dpi / 25.4;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sheet.wMM * pxPerMM);
  canvas.height = Math.round(sheet.hMM * pxPerMM);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // paper
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const MARGIN_MM = 4;
  const GAP_MM = 3;
  const FOOTER_MM = 9;
  const margin = MARGIN_MM * pxPerMM;
  const gap = GAP_MM * pxPerMM;
  const pw = photoMM.w * pxPerMM;
  const ph = photoMM.h * pxPerMM;
  // Capacity is computed in millimetres (the unit the print lab uses), then
  // converted to pixels only when drawing.
  const usableW = sheet.wMM - MARGIN_MM * 2;
  const usableH = sheet.hMM - MARGIN_MM * 2 - FOOTER_MM;
  const cols = Math.max(1, Math.floor((usableW + GAP_MM) / (photoMM.w + GAP_MM)));
  const rows = Math.max(1, Math.floor((usableH + GAP_MM) / (photoMM.h + GAP_MM)));
  const capacity = cols * rows;
  const count = Math.min(sheet.copies, capacity);

  const totalW = cols * pw + (cols - 1) * gap;
  const startX = (canvas.width - totalW) / 2;
  const startY = margin + 4 * pxPerMM;

  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (pw + gap);
    const y = startY + row * (ph + gap);
    ctx.drawImage(photo, x, y, pw, ph);
    // hairline cut marks at the corners
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = Math.max(1, pxPerMM * 0.12);
    const t = pxPerMM * 1.6;
    const corners: Array<[number, number, number, number]> = [
      [x, y, 1, 1], [x + pw, y, -1, 1], [x, y + ph, 1, -1], [x + pw, y + ph, -1, -1],
    ];
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of corners) {
      ctx.moveTo(cx, cy + dy * t);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * t, cy);
    }
    ctx.stroke();
  }

  // footer
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.font = `500 ${Math.round(2.4 * pxPerMM)}px "Manrope Variable", system-ui, sans-serif`;
  ctx.fillText(opts.label, margin, canvas.height - margin * 0.7);
  ctx.textAlign = "right";
  ctx.fillText(`${dpi} dpi · print at 100%`, canvas.width - margin, canvas.height - margin * 0.7);
  ctx.textAlign = "left";
  return canvas;
}

/** How many copies fit on the sheet at true size. */
export function sheetCapacity(photoMM: { w: number; h: number }, sheet: { wMM: number; hMM: number } = { wMM: 152.4, hMM: 101.6 }) {
  const usableW = sheet.wMM - 8;
  const usableH = sheet.hMM - 8 - 9;
  const cols = Math.max(1, Math.floor((usableW + 3) / (photoMM.w + 3)));
  const rows = Math.max(1, Math.floor((usableH + 3) / (photoMM.h + 3)));
  return cols * rows;
}

export function downloadPrintSheet(
  photo: HTMLCanvasElement,
  photoMM: { w: number; h: number },
  copies: number,
  label: string,
) {
  const sheet = buildPrintSheet(photo, photoMM, { wMM: 152.4, hMM: 101.6, copies }, { label });
  download(sheet, `lumen-print-sheet-${copies}x.jpg`, 300, {
    artist: "Lumen Portrait Studio, Lagos",
    description: label,
  });
}

/** Save a data URL as a downloadable text-free .json sidecar (metadata). */
export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Session archive: keeps the last N captures in IndexedDB. */
const DB_NAME = "lumen-studio";
const STORE = "captures";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no idb"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export type Capture = {
  id: string;
  mode: "passport" | "shoot" | "clip";
  label: string;
  /** still frame or generated poster; empty when only a clip is stored */
  dataUrl: string;
  createdAt: number;
  /** recorded video, stored as a Blob so clips survive a reload */
  blob?: Blob;
  mimeType?: string;
  meta?: Record<string, string | number | null>;
};

export async function saveCapture(c: Capture) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(c);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* storage may be unavailable — captures still live in memory */
  }
}

export async function listCaptures(): Promise<Capture[]> {
  try {
    const db = await openDb();
    const items = await new Promise<Capture[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as Capture[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteCapture(id: string) {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* noop */
  }
}
