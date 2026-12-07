/**
 * Studio-branded social cards.
 *
 * A captured frame becomes a finished piece: the portrait sits on the studio's
 * bone-coloured mount, with the occasion, set name, classifier confidence and
 * a single brass rule. Typography is drawn in the same faces the site uses so
 * the card looks like it came from the same room.
 */

export type SocialCardOptions = {
  occasion: string;
  kicker: string;
  backdrop: string;
  confidence: number;
  accent: string;
  place?: string;
  signature?: string;
  ratio?: "4:5" | "1:1";
};

const INK = "#171310";
const MUTE = "rgba(23,19,16,0.55)";
const BONE = "#f7f2ea";
const LINE = "rgba(23,19,16,0.12)";

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** The studio wordmark, drawn as text + a small aperture glyph. */
function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(23,19,16,0.28)";
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.arc(x, y, 11 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(23,19,16,0.45)";
  ctx.setLineDash([1.6 * scale, 3.2 * scale]);
  ctx.beginPath();
  ctx.arc(x, y, 7.4 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(x, y, 3.4 * scale, 4.4 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = BONE;
  ctx.beginPath();
  ctx.arc(x, y + 0.6 * scale, 1.15 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, weight: number, startPx: number, maxPx: number, maxWidth: number) {
  let px = startPx;
  do {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 2;
  } while (px > 10);
  return Math.min(startPx, Math.max(10, px));
}

export function buildSocialCard(frame: HTMLCanvasElement, opts: SocialCardOptions): HTMLCanvasElement {
  const ratio = opts.ratio ?? "4:5";
  const W = 1600;
  const H = ratio === "1:1" ? 1600 : 2000;

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d");
  if (!ctx) return frame;

  // ---- mount
  ctx.fillStyle = BONE;
  ctx.fillRect(0, 0, W, H);

  const pad = Math.round(W * 0.058);
  const footer = Math.round(H * 0.185);

  // ---- portrait window
  const winW = W - pad * 2;
  const winH = H - pad * 2 - footer;
  ctx.save();
  ctx.shadowColor = "rgba(23,19,16,0.18)";
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#000";
  rounded(ctx, pad, pad, winW, winH, 18);
  ctx.fill();
  ctx.restore();

  ctx.save();
  rounded(ctx, pad, pad, winW, winH, 18);
  ctx.clip();
  // cover-fit the frame
  const fw = frame.width;
  const fh = frame.height;
  const scale = Math.max(winW / fw, winH / fh);
  const dw = fw * scale;
  const dh = fh * scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(frame, pad + (winW - dw) / 2, pad + (winH - dh) / 2, dw, dh);
  // subtle bottom scrim so any caption stays legible
  const scrim = ctx.createLinearGradient(0, pad + winH * 0.72, 0, pad + winH);
  scrim.addColorStop(0, "rgba(23,19,16,0)");
  scrim.addColorStop(1, "rgba(23,19,16,0.3)");
  ctx.fillStyle = scrim;
  ctx.fillRect(pad, pad + winH * 0.72, winW, winH * 0.28);
  ctx.restore();

  // ---- footer: kicker, title, meta
  const fy = pad + winH + Math.round(footer * 0.24);
  drawMark(ctx, pad + 15, fy + 9, 1.45);

  ctx.fillStyle = MUTE;
  ctx.font = `600 ${Math.round(W * 0.0145)}px "Manrope Variable", ui-sans-serif, system-ui, sans-serif`;
  ctx.letterSpacing = "2.4px";
  ctx.fillText("LUMEN PORTRAIT STUDIO", pad + 44, fy + 3);
  ctx.letterSpacing = "0px";

  // accent rule
  ctx.fillStyle = opts.accent;
  ctx.fillRect(pad + 44, fy + Math.round(footer * 0.13), Math.round(W * 0.1), 2);

  const title = opts.occasion;
  const titleSize = fitFont(
    ctx,
    title,
    '"Fraunces Variable", ui-serif, Georgia, serif',
    400,
    Math.round(W * 0.062),
    Math.round(W * 0.032),
    W - pad * 2 - 44,
  );
  ctx.fillStyle = INK;
  ctx.font = `400 ${titleSize}px "Fraunces Variable", ui-serif, Georgia, serif`;
  ctx.fillText(title, pad, fy + Math.round(footer * 0.42));

  const meta = `${opts.backdrop}${opts.place ? " · " + opts.place : ""}`;
  ctx.fillStyle = MUTE;
  ctx.font = `500 ${Math.round(W * 0.0155)}px "Manrope Variable", ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(meta, pad, fy + Math.round(footer * 0.62));

  // confidence chip, right aligned
  const chipText = `${Math.round(opts.confidence * 100)}% match`;
  ctx.font = `600 ${Math.round(W * 0.0145)}px "Manrope Variable", ui-sans-serif, system-ui, sans-serif`;
  const chipW = ctx.measureText(chipText).width + 34;
  const chipH = Math.round(W * 0.030);
  const chipX = W - pad - chipW;
  const chipY = fy + Math.round(footer * 0.4);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.4;
  rounded(ctx, chipX, chipY, chipW, chipH, chipH / 2);
  ctx.stroke();
  ctx.fillStyle = opts.accent;
  ctx.beginPath();
  ctx.arc(chipX + 15, chipY + chipH / 2, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillText(chipText, chipX + 24, chipY + chipH / 2 + 5);

  // signature line, full width under the footer
  if (opts.signature) {
    ctx.fillStyle = MUTE;
    ctx.font = `400 ${Math.round(W * 0.0135)}px "Manrope Variable", ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(opts.signature, pad, H - Math.round(pad * 0.6));
  }

  // hairline separator
  ctx.fillStyle = LINE;
  ctx.fillRect(pad, H - Math.round(pad * 0.95), W - pad * 2, 1);

  return out;
}

/** Plain caption text a user can paste alongside the card. */
export function socialCaption(opts: SocialCardOptions): string {
  const pct = Math.round(opts.confidence * 100);
  return [
    `${opts.occasion} — ${opts.kicker}.`,
    `Shot on the ${opts.backdrop} set at Lumen Portrait Studio${opts.place ? ", " + opts.place : ""}.`,
    `Studio classification: ${opts.occasion} (${pct}% match).`,
    opts.signature ? `Signature frame: ${opts.signature}.` : "",
    "#LumenPortrait #LagosStudio",
  ]
    .filter(Boolean)
    .join("\n");
}
