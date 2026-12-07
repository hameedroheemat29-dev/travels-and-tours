import type { Backdrop } from "./backdrops";

/** deterministic pseudo-random */
function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function toHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

/** amt < 0 darkens toward black, amt > 0 lightens toward white */
function shade(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amt < 0) {
    const k = 1 + Math.max(-1, amt);
    return toHex([r * k, g * k, b * k]);
  }
  return toHex([r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt]);
}

function rgba(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/**
 * Paints a studio backdrop into a canvas context sized w×h.
 * Recipes are deterministic in composition (so a capture matches the preview),
 * but light texture may vary imperceptibly between frames — exactly like a
 * paper roll under a moving softbox.
 */
export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  b: Backdrop,
) {
  ctx.save();
  ctx.clearRect(0, 0, w, h);

  const base = b.base;
  const tone = b.tone ?? shade(base, -0.3);
  const rnd = mulberry(b.id.length * 977 + b.id.charCodeAt(0) * 31 + b.id.charCodeAt(b.id.length - 1));

  /* ---------- flat, compliance-safe colours ---------- */
  if (b.kind === "solid") {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, shade(base, 0.04));
    g.addColorStop(0.55, base);
    g.addColorStop(1, shade(base, -0.025));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  switch (b.recipe) {
    /* ---------- seamless paper sweep ---------- */
    case "sweep": {
      // wall: brighter upper-left, settling to the paper's own tone
      const wall = ctx.createLinearGradient(0, 0, w * 0.62, h);
      wall.addColorStop(0, shade(base, 0.26));
      wall.addColorStop(0.36, shade(base, 0.1));
      wall.addColorStop(0.72, base);
      wall.addColorStop(1, shade(base, -0.06));
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, w, h);

      // the curl — wall rolling into floor (kept subtle: paper, not a hillside)
      const curl = ctx.createLinearGradient(0, h * 0.72, 0, h);
      curl.addColorStop(0, rgba(tone, 0));
      curl.addColorStop(0.6, rgba(tone, 0.08));
      curl.addColorStop(1, rgba(tone, 0.2));
      ctx.fillStyle = curl;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);

      // key light: a broad, very soft falloff so there is no visible edge
      const pool = ctx.createRadialGradient(w * 0.3, h * 0.16, 0, w * 0.3, h * 0.2, w * 1.05);
      pool.addColorStop(0, "rgba(255,255,255,0.13)");
      pool.addColorStop(0.5, "rgba(255,255,255,0.04)");
      pool.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, w, h);

      break;
    }

    /* ---------- hand-painted canvas / dark falloff ---------- */
    case "vignette": {
      const g = ctx.createLinearGradient(0, 0, w * 0.7, h);
      g.addColorStop(0, shade(base, 0.18));
      g.addColorStop(0.55, base);
      g.addColorStop(1, shade(tone, -0.18));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // soft corner falloff, centred inside the frame
      const vg = ctx.createRadialGradient(w * 0.44, h * 0.36, Math.min(w, h) * 0.16, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(0.72, "rgba(0,0,0,0.06)");
      vg.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);

      break;
    }

    /* ---------- fluted plaster panel ---------- */
    case "fluted": {
      const g = ctx.createLinearGradient(0, 0, w * 0.45, h);
      g.addColorStop(0, shade(base, 0.2));
      g.addColorStop(0.62, base);
      g.addColorStop(1, shade(tone, -0.04));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const cols = 14;
      // integer boundaries: fractional widths leave 1px seams the eye reads
      // as aliasing across the whole panel
      for (let i = 0; i < cols; i++) {
        const x0 = Math.round((i * w) / cols);
        const x1 = Math.round(((i + 1) * w) / cols);
        const x = x0;
        const cw = Math.max(1, x1 - x0);
        const fl = ctx.createLinearGradient(x, 0, x + cw, 0);
        fl.addColorStop(0, "rgba(0,0,0,0.13)");
        fl.addColorStop(0.1, "rgba(255,255,255,0.2)");
        fl.addColorStop(0.34, "rgba(255,255,255,0.04)");
        fl.addColorStop(0.6, "rgba(0,0,0,0.05)");
        fl.addColorStop(0.88, "rgba(0,0,0,0.12)");
        fl.addColorStop(1, "rgba(0,0,0,0.17)");
        ctx.fillStyle = fl;
        ctx.fillRect(x, 0, cw, h);
      }

      // cross light from the left
      const sweep = ctx.createLinearGradient(0, 0, w, h * 0.4);
      sweep.addColorStop(0, "rgba(255,255,255,0.14)");
      sweep.addColorStop(0.5, "rgba(255,255,255,0.015)");
      sweep.addColorStop(1, "rgba(0,0,0,0.1)");
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, w, h);

      const fl2 = ctx.createLinearGradient(0, h * 0.72, 0, h);
      fl2.addColorStop(0, "rgba(0,0,0,0)");
      fl2.addColorStop(1, "rgba(0,0,0,0.16)");
      ctx.fillStyle = fl2;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      break;
    }

    /* ---------- window light ---------- */
    case "window": {
      const g = ctx.createLinearGradient(0, 0, w, h * 0.7);
      g.addColorStop(0, shade(base, 0.28));
      g.addColorStop(0.5, base);
      g.addColorStop(1, shade(tone, -0.04));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // soft daylight falling from the upper left
      const pool = ctx.createLinearGradient(0, 0, w * 0.75, h);
      pool.addColorStop(0, "rgba(255,255,255,0.3)");
      pool.addColorStop(0.45, "rgba(255,255,255,0.06)");
      pool.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, w, h);

      // ghost of a window frame, far enough back to stay out of focus
      ctx.save();
      ctx.globalAlpha = 0.09;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, w * 0.012);
      const wx = w * 0.08, wy = h * 0.06, ww = w * 0.26, wh = h * 0.4;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.beginPath();
      ctx.moveTo(wx + ww / 2, wy);
      ctx.lineTo(wx + ww / 2, wy + wh);
      ctx.moveTo(wx, wy + wh / 2);
      ctx.lineTo(wx + ww, wy + wh / 2);
      ctx.stroke();
      ctx.restore();
      break;
    }

    /* ---------- horizon gradient ---------- */
    case "horizon": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, shade(base, 0.24));
      g.addColorStop(0.46, base);
      g.addColorStop(0.78, shade(base, -0.05));
      g.addColorStop(1, shade(tone, -0.1));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.68, 0, w * 0.5, h * 0.68, w * 0.66);
      glow.addColorStop(0, "rgba(255,255,255,0.18)");
      glow.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      break;
    }

    /* ---------- confetti celebration set ---------- */
    case "confetti": {
      const g = ctx.createLinearGradient(0, 0, w * 0.8, h);
      g.addColorStop(0, shade(base, 0.1));
      g.addColorStop(0.6, base);
      g.addColorStop(1, shade(tone, -0.55));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const colours = [tone, "#f7f2ea", shade(tone, 0.25), shade(base, 0.2)];
      const count = Math.round((w * h) / 9000);
      for (let i = 0; i < count; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const s = Math.max(2, Math.min(w, h) * 0.012) * (0.6 + rnd() * 1.5);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rnd() * Math.PI * 2);
        ctx.globalAlpha = 0.1 + rnd() * 0.42;
        ctx.fillStyle = colours[Math.floor(rnd() * colours.length)];
        ctx.fillRect(-s / 2, -s / 2, s, s * (0.45 + rnd() * 0.8));
        ctx.restore();
      }

      const vg = ctx.createRadialGradient(w * 0.46, h * 0.4, Math.min(w, h) * 0.14, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(0,0,0,0.28)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
      break;
    }

    /* ---------- architectural arch ---------- */
    case "arch": {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, shade(base, 0.06));
      g.addColorStop(1, shade(tone, -0.16));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const r = w * 0.3;
      const springLine = h * 0.46;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - r, h);
      ctx.lineTo(cx - r, springLine);
      ctx.arc(cx, springLine, r, Math.PI, 0);
      ctx.lineTo(cx + r, h);
      ctx.closePath();
      const ag = ctx.createLinearGradient(cx - r, springLine - r, cx + r, h);
      ag.addColorStop(0, shade(base, 0.2));
      ag.addColorStop(0.5, shade(base, 0.06));
      ag.addColorStop(1, shade(tone, -0.14));
      ctx.fillStyle = ag;
      ctx.fill();
      ctx.restore();

      break;
    }

    /* ---------- duotone drape with a light shaft ---------- */
    case "duotone": {
      const g = ctx.createLinearGradient(0, 0, w * 0.85, h);
      g.addColorStop(0, shade(base, 0.16));
      g.addColorStop(0.55, base);
      g.addColorStop(1, shade(tone, -0.22));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // soft drape folds
      for (let i = 0; i < 5; i++) {
        const x = (i / 4) * w;
        const fold = ctx.createLinearGradient(x - w * 0.08, 0, x + w * 0.12, 0);
        fold.addColorStop(0, "rgba(0,0,0,0)");
        fold.addColorStop(0.5, i % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)");
        fold.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fold;
        ctx.fillRect(x - w * 0.08, 0, w * 0.2, h);
      }

      // light shaft from the top right
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const shaft = ctx.createLinearGradient(w, 0, w * 0.25, h);
      shaft.addColorStop(0, "rgba(255,235,205,0.18)");
      shaft.addColorStop(0.5, "rgba(255,235,205,0.04)");
      shaft.addColorStop(1, "rgba(255,235,205,0)");
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(w, 0);
      ctx.lineTo(w, h * 0.3);
      ctx.lineTo(w * 0.2, h);
      ctx.lineTo(w * 0.55, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      break;
    }

    default: {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
    }
  }

  ctx.restore();
}

/** Returns a canvas containing the backdrop, for use as a compositing layer. */
export function backdropCanvas(b: Backdrop, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  const ctx = c.getContext("2d");
  if (ctx) paintBackdrop(ctx, c.width, c.height, b);
  return c;
}

/** CSS background used for live previews (matches the canvas recipe). */
export function backdropCss(b: Backdrop): string {
  if (b.kind === "solid") return b.base;
  return b.swatch;
}
