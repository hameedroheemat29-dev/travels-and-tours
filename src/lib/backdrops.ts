/**
 * Backdrop library. Two families:
 *  - passport: flat, authority-safe colours (rendered to canvas, replace the real background)
 *  - shoot:    studio sets painted procedurally (gradient scrims, fluted panels, etc.)
 */

export type Backdrop = {
  id: string;
  name: string;
  group: "passport" | "shoot" | "both";
  kind: "solid" | "painted";
  /** base colour for solid backdrops / CSS preview */
  base: string;
  /** painted recipe */
  recipe?:
    | "sweep"
    | "vignette"
    | "fluted"
    | "window"
    | "horizon"
    | "confetti"
    | "arch"
    | "duotone";
  /** secondary tone for painted backdrops */
  tone?: string;
  /** swatch for the picker */
  swatch: string;
  note: string;
  safeFor?: string[];
  /**
   * Offered in the passport space but NOT accepted by any authority.
   *
   * Some people want a coloured passport-style portrait — a souvenir, a
   * church directory, a family set. Refusing to offer it just sends them
   * somewhere that won't tell them the truth, so it is available and marked.
   * The studio must keep warning: `safeFor` is empty, so no spec lists it as
   * compliant, and the checklist blocks the shutter.
   */
  creative?: boolean;
  /** optional photographic plate used for editorial card surfaces */
  plate?: string;
};

export const backdrops: Backdrop[] = [
  // ——— Passport safe ———
  {
    id: "pure-white",
    name: "Pure White",
    group: "passport",
    kind: "solid",
    base: "#ffffff",
    swatch: "#ffffff",
    note: "Nigeria, US, India, China",
    safeFor: ["ng", "us", "in", "cn"],
  },
  {
    id: "soft-white",
    name: "Soft White",
    group: "passport",
    kind: "solid",
    base: "#fbfaf8",
    swatch: "#fbfaf8",
    note: "Schengen, gentle on warm skin",
    safeFor: ["eu", "us"],
  },
  {
    id: "studio-grey",
    name: "Studio Grey",
    group: "passport",
    kind: "solid",
    base: "#d9dadc",
    swatch: "#d9dadc",
    note: "United Kingdom",
    safeFor: ["uk"],
  },
  {
    id: "ivory",
    name: "Warm Ivory",
    group: "passport",
    kind: "solid",
    base: "#f1ece2",
    swatch: "#f1ece2",
    note: "UK cream option",
    safeFor: ["uk"],
  },
  {
    id: "pale-blue",
    name: "Pale Blue",
    group: "passport",
    kind: "solid",
    base: "#e3edf5",
    swatch: "#e3edf5",
    note: "Some visa authorities",
  },
  {
    id: "studio-red",
    name: "Studio Red",
    group: "passport",
    kind: "solid",
    /*
     * Matched by sampling the owner's reference photograph: a bright, fully
     * saturated paper red, not a dark wine. The reference reads rgb(246,46,59)
     * across the flat areas; the darker values near its top edge are the
     * original studio's falloff, which a passport ground must not reproduce.
     */
    base: "#f5303d",
    swatch: "#f5303d",
    note: "Plain, evenly lit — a colour portrait ground; no authority accepts red",
    creative: true,
  },

  // ——— Shoot sets ———
  {
    id: "ivory-sweep",
    name: "Ivory Sweep",
    group: "shoot",
    kind: "painted",
    base: "#efe6d6",
    tone: "#cdb99b",
    recipe: "sweep",
    swatch: "linear-gradient(150deg,#f7f2ea,#e4d7c1 70%,#cdb99b)",
    note: "Seamless paper, warm key light",
    plate: "/img/set-ivory.jpg",
  },
  {
    id: "bone-paper",
    name: "Bone Paper",
    group: "shoot",
    kind: "painted",
    base: "#eae3d7",
    tone: "#cfc3b0",
    recipe: "vignette",
    swatch: "radial-gradient(circle at 50% 40%,#f3ede2,#d8ccb8)",
    note: "Hand-painted canvas, soft falloff",
  },
  {
    id: "terracotta",
    name: "Terracotta",
    group: "shoot",
    kind: "painted",
    base: "#a9502f",
    tone: "#6d2c1a",
    recipe: "sweep",
    swatch: "linear-gradient(150deg,#b85c34,#9a4426 55%,#66281a)",
    note: "Rich clay wall, birthday favourite",
  },
  {
    id: "candlelight",
    name: "Candlelight",
    group: "shoot",
    kind: "painted",
    base: "#3a2418",
    tone: "#c08a52",
    recipe: "vignette",
    swatch: "radial-gradient(circle at 58% 32%,#7a4d2c,#2e1c12 72%)",
    note: "Dark luxury, warm rim",
  },
  {
    id: "sage",
    name: "Sage Studio",
    group: "shoot",
    kind: "painted",
    base: "#6b7a63",
    tone: "#3f4a3b",
    recipe: "sweep",
    swatch: "linear-gradient(150deg,#7d8c73,#5c6a58 60%,#3f4a3b)",
    note: "Muted green, editorial calm",
  },
  {
    id: "graphite",
    name: "Graphite",
    group: "shoot",
    kind: "painted",
    base: "#3c4043",
    tone: "#1c1e20",
    recipe: "vignette",
    swatch: "radial-gradient(circle at 50% 38%,#4c5154,#1b1d1f)",
    note: "Corporate signature",
  },
  {
    id: "midnight",
    name: "Midnight Blue",
    group: "shoot",
    kind: "painted",
    base: "#1f2a3d",
    tone: "#0b111c",
    recipe: "vignette",
    swatch: "radial-gradient(circle at 60% 30%,#33435e,#0a0f18)",
    note: "High-drama editorial",
  },
  {
    id: "gold-hour",
    name: "Gold Hour",
    group: "shoot",
    kind: "painted",
    base: "#d8b47c",
    tone: "#a97b3f",
    recipe: "horizon",
    swatch: "linear-gradient(180deg,#f0d9ad,#d8b47c 55%,#a97b3f)",
    note: "Warm gradient, birthday",
  },
  {
    id: "fluted",
    name: "Fluted Plaster",
    group: "shoot",
    kind: "painted",
    base: "#e7dccb",
    tone: "#c9b598",
    recipe: "fluted",
    swatch: "repeating-linear-gradient(90deg,#efe6d6 0 10px,#dccdb5 10px 14px)",
    note: "Architectural set, wedding",
  },
  {
    id: "window",
    name: "Window Light",
    group: "shoot",
    kind: "painted",
    base: "#e8e4dc",
    tone: "#b9b4aa",
    recipe: "window",
    swatch: "linear-gradient(105deg,#f6f2ea 0 40%,#ded9cf 50%,#efe9df 62%)",
    note: "Soft daylight, everyday",
  },
  {
    id: "arch",
    name: "Arch & Shadow",
    group: "shoot",
    kind: "painted",
    base: "#c6a98a",
    tone: "#7d5c41",
    recipe: "arch",
    swatch: "radial-gradient(ellipse at 50% 100%,#d8bfa1,#a8835f 60%,#70503a)",
    note: "Sculptural, milestone",
  },
  {
    id: "confetti",
    name: "Confetti Set",
    group: "shoot",
    kind: "painted",
    base: "#b0502f",
    tone: "#e7c37e",
    recipe: "confetti",
    swatch: "radial-gradient(circle at 30% 30%,#f0d9ad 0 2px,transparent 2px),linear-gradient(150deg,#b85c34,#8e3f24)",
    note: "Celebration, birthday",
  },
  {
    id: "crimson",
    name: "Crimson Drape",
    group: "shoot",
    kind: "painted",
    base: "#7b2d3b",
    tone: "#40121b",
    recipe: "duotone",
    swatch: "linear-gradient(160deg,#8f3546,#5c1f29 60%,#2e1016)",
    note: "Traditional ceremony",
  },
  {
    id: "emerald",
    name: "Emerald Velvet",
    group: "shoot",
    kind: "painted",
    base: "#1f3b2e",
    tone: "#0d1f17",
    recipe: "vignette",
    swatch: "radial-gradient(circle at 52% 34%,#2c5241,#0c1b14)",
    note: "Milestone, editorial",
  },
  {
    id: "sand",
    name: "Sand Sweep",
    group: "shoot",
    kind: "painted",
    base: "#ddd0bc",
    tone: "#bda98d",
    recipe: "sweep",
    swatch: "linear-gradient(150deg,#eee4d3,#d8c9b0 62%,#bda98d)",
    note: "Family, timeless",
  },
  {
    id: "sky",
    name: "Sky Panel",
    group: "shoot",
    kind: "painted",
    base: "#cdd9de",
    tone: "#a9bcc4",
    recipe: "horizon",
    swatch: "linear-gradient(180deg,#e6eef0,#cdd9de 60%,#a9bcc4)",
    note: "Everyday, fresh",
  },
  {
    id: "neon",
    name: "Neon Rim",
    group: "shoot",
    kind: "painted",
    base: "#241a2e",
    tone: "#b0502f",
    recipe: "duotone",
    swatch: "linear-gradient(140deg,#2b1f38,#b0502f 130%)",
    note: "Editorial, after-dark",
  },
  {
    id: "forest",
    name: "Forest Depth",
    group: "shoot",
    kind: "painted",
    base: "#33452f",
    tone: "#172116",
    recipe: "vignette",
    swatch: "radial-gradient(circle at 50% 36%,#41562f,#131c12)",
    note: "Milestone, ceremony",
  },
  {
    id: "rose",
    name: "Rose Quartz",
    group: "shoot",
    kind: "painted",
    base: "#d8b3ad",
    tone: "#a87f7b",
    recipe: "sweep",
    swatch: "linear-gradient(150deg,#e8cfc9,#d8b3ad 58%,#a87f7b)",
    note: "Soft blush sweep, portraits",
  },
  {
    id: "warm-ivory",
    name: "Warm Ivory",
    group: "shoot",
    kind: "painted",
    base: "#f0e7d7",
    tone: "#dccbb2",
    recipe: "horizon",
    swatch: "linear-gradient(180deg,#faeedd,#f0e7d7 55%,#dccbb2)",
    note: "Family, high key",
  },
];

export const backdropsById = Object.fromEntries(backdrops.map((b) => [b.id, b]));

export function backdropSwatchCss(b: Backdrop): string {
  return b.kind === "solid" ? b.base : b.swatch;
}
