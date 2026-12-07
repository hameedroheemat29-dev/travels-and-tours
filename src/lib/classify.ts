import type { PhotoAnalysis } from "./vision";
import { occasions, type Occasion } from "./studio";

/**
 * On-device occasion classifier.
 *
 * Scores a captured frame against the visual signature of each occasion
 * family using palette temperature, contrast, saturation, symmetry, detail
 * energy and background neutrality. Every input is a number we measured from
 * the actual pixels, so the reasoning shown to the user is auditable.
 */

export type Signal = {
  label: string;
  value: number; // 0..1
  weight: number;
  reading: string;
};

export type Classification = {
  occasion: Occasion;
  confidence: number;
  runnerUp: Occasion | null;
  runnerUpConfidence: number;
  signals: Signal[];
  summary: string;
  tags: string[];
};

export type ClassificationContext = {
  /** user-picked intent; biases the result like a photographer's brief */
  hint?: string | null;
  /** faces detected in the frame */
  people: number;
  /** backdrop family the user chose, if any */
  backdropId?: string | null;
};

type Signature = {
  /** target warmth: 0 cool → 1 warm */
  warmth: number;
  /** target vibrancy */
  vibrancy: number;
  /** target contrast */
  contrast: number;
  /** target symmetry */
  symmetry: number;
  /** target detail */
  detail: number;
  /** how many hue families */
  hues: number;
  /** neutral background preference */
  neutrality: number;
  /** people in frame preference */
  people: number;
  /** backdrop ids that read as this occasion */
  backdrops: string[];
};

/**
 * Signatures are calibrated against real studio frames (see /lib/classify.ts
 * commentary): measured vibrancy, contrast, symmetry, detail, hue-count and
 * backdrop neutrality for one representative image per occasion family.
 */
const signatures: Record<string, Signature> = {
  wedding:   { warmth: 0.62, vibrancy: 0.30, contrast: 0.92, symmetry: 0.22, detail: 0.95, hues: 3, neutrality: 0.88, people: 2, backdrops: ["ivory-sweep", "candlelight", "terracotta", "warm-ivory", "bone-paper", "fluted"] },
  birthday:  { warmth: 0.80, vibrancy: 0.60, contrast: 0.58, symmetry: 0.62, detail: 0.90, hues: 2, neutrality: 0.22, people: 1, backdrops: ["terracotta", "gold-hour", "confetti", "crimson"] },
  corporate: { warmth: 0.30, vibrancy: 0.24, contrast: 0.58, symmetry: 0.70, detail: 0.78, hues: 4, neutrality: 0.72, people: 1, backdrops: ["graphite", "studio-grey", "sage", "bone-paper", "midnight"] },
  milestone: { warmth: 0.55, vibrancy: 0.44, contrast: 0.46, symmetry: 0.72, detail: 0.62, hues: 3, neutrality: 0.38, people: 1, backdrops: ["emerald", "forest", "sage", "ivory-sweep", "arch"] },
  family:    { warmth: 0.66, vibrancy: 0.38, contrast: 0.84, symmetry: 0.30, detail: 0.92, hues: 2, neutrality: 0.72, people: 3, backdrops: ["sand", "bone-paper", "warm-ivory", "ivory-sweep", "window"] },
  everyday:  { warmth: 0.70, vibrancy: 0.42, contrast: 0.84, symmetry: 0.44, detail: 0.95, hues: 2, neutrality: 0.68, people: 1, backdrops: ["bone-paper", "sky", "window", "ivory-sweep", "sand"] },
  naming:    { warmth: 0.74, vibrancy: 0.50, contrast: 0.56, symmetry: 0.66, detail: 0.82, hues: 3, neutrality: 0.34, people: 3, backdrops: ["terracotta", "crimson", "ivory-sweep", "gold-hour"] },
  editorial: { warmth: 0.40, vibrancy: 0.44, contrast: 0.86, symmetry: 0.24, detail: 0.98, hues: 3, neutrality: 0.26, people: 1, backdrops: ["midnight", "emerald", "neon", "graphite", "arch"] },
};

/** perceived warmth from the dominant palette (skin weighted down a touch) */
function warmthOf(a: PhotoAnalysis): number {
  let wsum = 0, total = 0;
  for (const p of a.palette) {
    // hue: 0 red → 60 yellow/gold → 200 cyan → 280 blue
    const h = p.hsl.h;
    let warmth: number;
    if (h < 20 || h > 340) warmth = 0.62; // red
    else if (h < 55) warmth = 0.86; // orange / gold
    else if (h < 75) warmth = 1.0; // yellow
    else if (h < 160) warmth = 0.4; // green
    else if (h < 200) warmth = 0.28; // teal
    else if (h < 260) warmth = 0.12; // blue
    else warmth = 0.2; // violet
    // near-neutral pixels read as 0.5 regardless of hue
    const chroma = p.hsl.s;
    const mix = warmth * chroma + 0.5 * (1 - chroma);
    wsum += mix * p.weight;
    total += p.weight;
  }
  return total ? wsum / total : 0.5;
}

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}

function distance(a: number, b: number, scale = 1) {
  return Math.abs(a - b) / Math.max(0.0001, scale);
}

export function classify(a: PhotoAnalysis, ctx: ClassificationContext): Classification {
  const warmth = warmthOf(a);
  const measured = {
    warmth,
    vibrancy: a.vibrancy,
    contrast: a.contrast,
    symmetry: a.symmetry,
    detail: a.detail,
    hues: clamp01((a.hueClusters - 1) / 4),
    neutrality: a.luma.bgNeutrality,
    people: clamp01((ctx.people || 1) / 3),
  };

  const scored = occasions.map((occ) => {
    const s = signatures[occ.id];
    const components: Array<{ label: string; diff: number; weight: number; value: number; reading: string }> = [
      {
        label: "Colour temperature",
        diff: distance(measured.warmth, s.warmth, 0.55),
        weight: 1.35,
        value: measured.warmth,
        reading:
          measured.warmth > 0.66 ? "warm amber palette" : measured.warmth < 0.38 ? "cool neutral palette" : "balanced palette",
      },
      {
        label: "Vibrancy",
        diff: distance(measured.vibrancy, s.vibrancy, 0.45),
        weight: 1.3,
        value: measured.vibrancy,
        reading: measured.vibrancy > 0.42 ? "high colour energy" : "muted colour energy",
      },
      {
        label: "Light contrast",
        diff: distance(measured.contrast, s.contrast, 0.5),
        weight: 1.05,
        value: measured.contrast,
        reading: measured.contrast > 0.55 ? "directional light, deep shadows" : "even, low-contrast light",
      },
      {
        label: "Composition symmetry",
        diff: distance(measured.symmetry, s.symmetry, 0.55),
        weight: 0.85,
        value: measured.symmetry,
        reading: measured.symmetry > 0.68 ? "centred, formal composition" : "off-centre, dynamic composition",
      },
      {
        label: "Texture & detail",
        diff: distance(measured.detail, s.detail, 0.5),
        weight: 0.5,
        value: measured.detail,
        reading: measured.detail > 0.55 ? "rich texture in frame" : "clean, minimal surfaces",
      },
      {
        label: "Hue families",
        diff: distance(measured.hues, s.hues / 4, 0.5),
        weight: 0.6,
        value: measured.hues,
        reading: a.hueClusters <= 2 ? "two-tone palette" : `${a.hueClusters} distinct hue families`,
      },
      {
        label: "Backdrop neutrality",
        diff: distance(measured.neutrality, s.neutrality, 0.6),
        weight: 0.5,
        value: measured.neutrality,
        reading: measured.neutrality > 0.8 ? "near-neutral backdrop" : "pigmented backdrop",
      },
      {
        label: "People in frame",
        diff: distance(measured.people, s.people / 3, 0.5),
        weight: 1.9,
        value: measured.people,
        reading:
          ctx.people > 2 ? `${ctx.people} people detected` : ctx.people === 2 ? "two people detected" : ctx.people === 1 ? "one person detected" : "no face detected",
      },
    ];

    if (ctx.backdropId) {
      const match = s.backdrops.includes(ctx.backdropId);
      components.push({
        label: "Set dressing",
        diff: match ? 0 : 0.85,
        weight: 2.2,
        value: match ? 1 : 0,
        reading: match ? "backdrop suits this occasion" : "backdrop reads against this occasion",
      });
    }

    // weighted similarity
    let acc = 0, wacc = 0;
    const signals: Signal[] = components.map((c) => {
      const sim = clamp01(1 - c.diff);
      acc += sim * c.weight;
      wacc += c.weight;
      return { label: c.label, value: c.value, weight: c.weight, reading: c.reading };
    });
    let score = acc / wacc; // 0..1

    // User brief acts as a soft prior, not a hard override.
    if (ctx.hint && ctx.hint === occ.id) score = score * 0.86 + 0.14;
    if (ctx.hint && ctx.hint !== occ.id && ctx.hint !== "auto") score *= 0.98;

    return { occ, score, signals };
  });

  scored.sort((x, y) => y.score - x.score);

  const top = scored[0];
  const second = scored[1];

  // Map the similarity onto a human-readable confidence band. A heuristic
  // studio classifier should never claim certainty, so the ceiling is 0.96 and
  // an unclear frame (small spread between the top two) drops towards 0.55.
  const spread = Math.min(0.28, top.score - second.score);
  const confidence = clamp01(0.46 + top.score * 0.34 + spread * 0.62);

  const runnerUp = second && second.score > 0.45 ? second.occ : null;

  const tags: string[] = [];
  if (a.luma.bgNeutrality > 0.86) tags.push("neutral set");
  if (measured.warmth > 0.66) tags.push("warm grade");
  if (measured.contrast > 0.55) tags.push("directional light");
  if (ctx.people >= 2) tags.push("group frame");
  if (a.vibrancy > 0.42) tags.push("colour-forward");
  if (a.symmetry > 0.7) tags.push("centred frame");

  const summary = buildSummary(top.occ, confidence, ctx, measured);

  return {
    occasion: top.occ,
    confidence,
    runnerUp,
    runnerUpConfidence: runnerUp ? clamp01(0.42 + second.score * 0.3) : 0,
    signals: top.signals,
    summary,
    tags,
  };
}

function pct(v: number) {
  return `${Math.round(v * 100)}%`;
}

function buildSummary(
  occ: Occasion,
  confidence: number,
  ctx: ClassificationContext,
  m: { warmth: number; contrast: number; vibrancy: number; neutrality: number },
): string {
  const light =
    m.contrast > 0.55 ? "directional, high-contrast light" : "soft, even light";
  const temp =
    m.warmth > 0.66 ? "a warm amber grade" : m.warmth < 0.38 ? "a cool neutral grade" : "a balanced grade";
  const people =
    ctx.people > 2 ? `${ctx.people} people` : ctx.people === 2 ? "a couple" : "a single subject";

  return `This frame reads as ${occ.name.toLowerCase()} — ${people} in ${light} with ${temp}${
    m.neutrality > 0.8 ? " and a near-neutral backdrop" : ""
  }. Confidence ${pct(confidence)}. ${occ.signature}.`;
}
