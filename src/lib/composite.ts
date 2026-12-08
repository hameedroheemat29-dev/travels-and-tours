import type { Backdrop } from "./backdrops";
import { paintBackdrop } from "./paint";
import type { FaceBox } from "./vision";

export type FrameGeometry = {
  /** source rect in video pixel space */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  mirrored: boolean;
  /**
   * The camera could not supply the designed head-to-shoulders rectangle —
   * usually because the visitor is standing too close. The frame is still
   * valid, but it is tighter than the guide promises, so the studio says so.
   */
  tooClose?: boolean;
};

/**
 * FaceDetection returns a box from mid-forehead to chin. These two ratios turn
 * that box into a head: the physical crown sits this far above the box top,
 * and the eyes sit this far below it. Every consumer must use these.
 */
export const HEAD_CROWN_RATIO = 0.35;
export const HEAD_EYES_RATIO = 0.42;

export type Framing = {
  /** head height as a fraction of the printed frame (drives crop size only) */
  headFraction: number;
  /** eye line measured from the bottom of the frame (used for preview guides) */
  eyeFromBottom: number;
  /** user zoom multiplier 0.7..1.4 */
  zoom: number;
  /** user vertical nudge -1..1, positive moves the subject down the frame */
  nudgeY: number;
  /** when no face is found, this fraction of the video height is used */
  fallbackFill: number;
  /** 0..1 — how strongly auto-framing follows the detected face */
  auto: number;
  /**
   * What the crop is solved against.
   *  "eye"   — weld the eye line to the guide. Passport: officers measure it.
   *  "crown" — pin the top of the head, let the body fall where it may.
   */
  anchor?: "eye" | "crown";
  /**
   * anchor="crown": margin above the crown, as a fraction of crop height.
   *
   * The composition decides this — see `portraitFraming`. The old default of
   * 5% drove the crown into the top edge and pushed the chin to the middle of
   * the frame, which looks like a face hovering in white space.
   */
  crownMargin?: number;
  /**
   * Portrait framing. When set, the crop is not allowed to dip below the top
   * of the frame chasing an eye line, so a head-to-toe shot keeps the feet in.
   */
  fullBody?: boolean;
  /**
   * Head-heights of chest that must remain below the chin (0 = head only).
   * Set from the passport specification; a photoshoot leaves it unset.
   */
  chestBelowChin?: number;
};

export const defaultFraming: Framing = {
  headFraction: 0.62,
  eyeFromBottom: 0.6,
  zoom: 1,
  nudgeY: 0,
  fallbackFill: 0.94,
  auto: 1,
  anchor: "eye",
};

/**
 * The two studios frame for different things, and that difference is the
 * product, not a setting.
 *
 *   passport — head and shoulders, solved so the head fills 50–69% of the
 *              frame and the eyes land on the official guide. Nothing else
 *              is in the photograph, which is what the authority wants.
 *   shoot    — head to toe, the whole person in the set. The head is pinned
 *              near the top and the crop reaches down to the feet, so the
 *              pose, the clothes and the painted backdrop all carry.
 */
export const passportFraming: Framing = { ...defaultFraming };

export const shootFraming: Framing = {
  // A head-to-toe sitting puts the head at roughly a tenth of the frame. Asking
  // for anything more (0.13 was still a half-body crop on a portrait aspect)
  // makes the crop run out of sensor before it reaches the feet.
  headFraction: 0.095,
  eyeFromBottom: 0.88,
  zoom: 1,
  nudgeY: 0,
  fallbackFill: 0.9,
  auto: 0.7,
  anchor: "crown",
  crownMargin: 0.05,
  fullBody: true,
};

/**
 * Work out the crop of the camera frame that fills the printed format while
 * keeping the head at the size the specification demands.
 *
 * The crop always fills the target (never letterboxed), so the composition
 * reads like the finished photograph rather than a photo floating on a
 * backdrop. Only the *size* of the crop and its gentle vertical weighting are
 * influenced by the face — the head-height check on the right does the rest.
 */
export function computeGeometry(
  vw: number,
  vh: number,
  aspect: number, // target width / height
  face: FaceBox | null,
  f: Framing,
): FrameGeometry {
  if (!vw || !vh) return { sx: 0, sy: 0, sw: 1, sh: 1, mirrored: false, tooClose: false };

  // Largest rectangle of the target aspect that fits inside the video.
  const maxW = Math.min(vw, vh * aspect);
  const maxH = maxW / aspect;

  // Place the crop so the requested head fraction AND eye line are honoured.
  // FaceDetection's box spans forehead→chin, so the physical crown sits about
  // 0.35 box-heights above the box top and the eyes about 0.42 below it.
  //
  // These are exported because three places have to agree on them or the
  // frame comes out short: this solver, `vision.ts` (which reports the eye
  // line the checklist measures), and `studio.ts` (which derives how much
  // chest fits). A 2% disagreement here was worth 0.1 head-heights of chest.
  const CROWN = HEAD_CROWN_RATIO;
  const EYES = HEAD_EYES_RATIO;

  let cropH: number;
  let eyeY: number | null = null;
  let hasFace = false;
  /**
   * True when the designed crop is taller than any rectangle of this aspect
   * that fits in the camera frame — usually because the visitor is too close.
   */
  let tooClose = false;

  // A malformed box (missing centre, NaN from a half-initialised model) must
  // not poison the crop maths — NaN here became a fully black export once.
  hasFace =
    !!face &&
    Number.isFinite(face.h) &&
    Number.isFinite(face.cx) &&
    Number.isFinite(face.headTop) &&
    face.h > 0.02;

  if (hasFace && face) {
    const faceH = face.h * vh;
    const crownY = (face.headTop - face.h * CROWN) * vh;
    const boxEyeY = (face.headTop + face.h * EYES) * vh;
    eyeY = boxEyeY;

    // crop height that yields the requested head fraction (crown → chin).
    // Floor is low on purpose: head-to-toe framing puts the head at roughly a
    // tenth of the frame, and clamping at 0.2 made a full-body shot impossible.
    const headPx = faceH * (1 + CROWN);
    // The passport contract is head AND shoulders. Once the authority's head
    // band is known, the tallest crop that still lets the frame reach the
    // chest is `headPx * (1 + chestBelowChin)`; asking for a smaller head than
    // that band allows just crops the chest off for no reason. So the request
    // is floored by the chest, and the band then clamps it back — the two
    // constraints are applied in that order deliberately, because the band is
    // the one an officer measures.
    /*
     * Head-to-shoulders needs a frame roughly 2.3 head-heights tall. On a
     * close-up subject that is taller than the sensor has pixels, and the old
     * code did not notice: it asked for the crop anyway, the `sy` clamp pushed
     * it back to zero, and the eye line quietly slid from 58% to 79% while the
     * chest figure looked fine. The crop is capped at the sensor *before* the
     * anchor is solved, so what comes out is a real rectangle of the camera
     * image, scaled to fill the print — never a rectangle that starts above
     * y=0.
     */
    const chestH = headPx * (1 + Math.max(0, f.chestBelowChin ?? 0));
    const wantHRaw = Math.max(chestH, headPx / Math.max(0.06, Math.min(0.85, f.headFraction)));
    const wantH = Math.min(wantHRaw, maxH);
    /*
     * Don't crop so hard the export turns to mush — but express that as a
     * fraction of the source, not a fixed pixel count. The old 460px floor was
     * larger than the crop a passport head actually wants (wantH can be ~135px
     * from a 720p webcam), so it silently overrode the requested head height
     * and every frame came back as a half-body shot.
     *
     * 0.2 is only a guard against a degenerate crop. It used to be 0.75, and
     * that was wrong in a way the tests caught: a 720p webcam forces a wide
     * 567px crop, which has nowhere near the vertical room for a 59% head AND
     * the chest below it. The solver quietly gave up on the specification and
     * framed the head at 41% instead — the exact "head and shoulders is
     * actually a face crop" complaint this work exists to fix. A softer
     * export that honours the contract beats a sharp one that ignores it, and
     * the frame is rendered at 600 dpi on the way out anyway.
     */
    /*
     * The floor exists only to stop a degenerate crop when the head is a
     * handful of pixels. 0.2 of the sensor is far too high for a passport: a
     * visitor who steps back to head-to-shoulders distance has a head around
     * 18% of the sensor, and a 0.2 floor then refuses the crop they just
     * earned and stops the frame short of the chest. The floor is now
     * expressed in head-heights instead, which is the unit that actually
     * matters here.
     */
    const minH = Math.min(maxH, Math.max(48, headPx * 0.9));
    // Only the zoom may trim further; the head-size solver is never overridden.
    cropH = Math.min(maxH, Math.max(minH, wantH / Math.max(0.7, f.zoom)));

    /*
     * When the sensor cannot supply the designed rectangle, the head comes out
     * larger than asked for and the frame ends up tighter than head-to-
     * shoulders. There is no fixing that in the maths — a 16:9 camera has 560
     * pixels of vertical room in a 35:45 crop and a close-up subject needs
     * more. So the geometry reports the shortfall and the studio asks the
     * visitor to step back, instead of quietly delivering a different
     * photograph from the one the guide is drawing.
     */
    if (wantHRaw > maxH + 1) tooClose = true;
  } else {
    cropH = Math.min(maxH, (vh * Math.min(1, Math.max(0.45, f.fallbackFill))) / Math.max(0.7, f.zoom));
  }

  let cropW = cropH * aspect;
  if (cropW > vw) {
    cropW = vw;
    cropH = cropW / aspect;
  }
  if (cropH > vh) {
    cropH = vh;
    cropW = cropH * aspect;
  }

  // Solve the anchor so the head lands between the top of the frame and the
  // eye guide. With a face we know the crown↔eye distance in pixels.
  let sy: number;
  let cx = vw / 2;

  if (hasFace && face && eyeY !== null) {
    const crownY = (face.headTop - face.h * CROWN) * vh;

    // How should the head sit in the crop?
    //  - "eye":   eye line welded to the guide. Correct for a passport, where
    //             the officer measures eye height. Wrong for a portrait, where
    //             welding the eye at 60% pushes the crop down to the knees.
    //  - "crown": a fixed margin above the crown, so the head lands near the
    //             top of the frame and everything below it is free for the
    //             shoulders, torso and feet of a head-to-toe shot.
    if ((f.anchor ?? "eye") === "crown") {
      const crownMargin = Math.max(0.04, Math.min(0.22, f.crownMargin ?? 0.09));
      const desiredCrownY = cropH * crownMargin;

      if (f.fullBody) {
        // Take the crown where the margin asks for it, then let the vertical
        // nudge slide the whole shot up or down without changing the scale.
        sy = crownY - desiredCrownY;
      } else {
        // Portraits keep a whisper of the eye line so the face doesn't drift
        // inside the frame as the subject moves, but the crown still leads.
        const eyeFromTop = 1 - f.eyeFromBottom;
        const syFromEye = eyeY - cropH * eyeFromTop;
        const syFromCrown = crownY - desiredCrownY;
        sy = syFromEye * 0.35 + syFromCrown * 0.65;
      }
    } else {
      const eyeFromTop = 1 - f.eyeFromBottom;
      // try to put the eye line exactly on the guide
      const desiredEyeY = cropH * eyeFromTop;
      // and keep a sane crown margin (~8% of the frame)
      const crownMargin = Math.max(0.05, Math.min(0.14, 1 - f.eyeFromBottom - f.headFraction * 0.55));
      const desiredCrownY = cropH * crownMargin;

      const syFromEye = eyeY - desiredEyeY;
      const syFromCrown = crownY - desiredCrownY;
      /*
       * With a chest target, the eye line decides on its own.
       *
       * The blend exists so the head does not drift inside the frame as the
       * subject moves, and on a photoshoot that is exactly right. On a
       * passport it is actively harmful: the amount of chest in the frame is
       * `e/h - 0.42/1.35`, which is a formula in the eye line and nothing
       * else. Blending even a third of the crown term into the anchor pulls
       * the crop up, lifts the chin with it, and quietly returns 0.59 of
       * head-heights of chest where the specification allows 0.70. The
       * measurements the officer reads therefore win outright whenever the
       * contract names a chest.
       */
      sy = f.chestBelowChin != null ? syFromEye : syFromEye * 0.68 + syFromCrown * 0.32;
    }

    const followX = Math.min(1, Math.max(0, f.auto)) * 0.6;
    cx = vw / 2 + (face.cx * vw - vw / 2) * followX;
  } else {
    sy = vh / 2 - cropH / 2;
  }

  // blend back towards the video centre when auto-framing is dialled down
  const centreY = vh / 2 - cropH / 2;
  sy = centreY + (sy - centreY) * Math.min(1, Math.max(0, f.auto));
  sy += f.nudgeY * cropH * 0.28;

  let sx = cx - cropW / 2;
  if (!Number.isFinite(sx)) sx = 0;
  if (!Number.isFinite(sy)) sy = 0;
  sx = Math.min(Math.max(0, sx), Math.max(0, vw - cropW));
  sy = Math.min(Math.max(0, sy), Math.max(0, vh - cropH));

  // Final sanity pass: computeGeometry feeds drawImage directly, and a single
  // NaN silently paints nothing at all.
  const safe = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
  return {
    sx: safe(sx, 0),
    sy: safe(sy, 0),
    sw: safe(cropW, vw),
    sh: safe(cropH, vh),
    mirrored: false,
    tooClose,
  };
}

/**
 * A truly flat colour field.
 *
 * paintBackdrop() gives a set a mood — a gradient falloff, a paper texture, a
 * vignette. That is exactly right for a portrait and exactly wrong for a
 * passport: the authority measures the background, and an uneven white is a
 * rejection. Solid backdrops therefore paint as one fill when `plain` is set.
 */
function flatFill(ctx: CanvasRenderingContext2D, w: number, h: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export type RenderArgs = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  video: HTMLVideoElement | HTMLCanvasElement;
  /** null renders the camera alone — no painted ground, no cut-out */
  backdrop: Backdrop | null;
  mask: HTMLCanvasElement | null;
  face: FaceBox | null;
  framing: Framing;
  /** show the un-composited camera (for calibrating light) */
  showRaw?: boolean;
  /**
   * "camera" is the neutral studio look: a touch of lift in the shadows, a
   * little contrast, and honest saturation. It exists because a browser
   * webcam delivers a flat, slightly grey image — every phone applies this
   * treatment in hardware and every real camera does it in the JPEG engine,
   * so an untreated feed reads as "webcam", not "camera".
   *
   * Critically it is a *display* grade. The compliance checks read the
   * untransformed pixels via analyseFrame, so brightening the preview can
   * never talk someone into a passport photograph that is actually too dark.
   */
  grade?: "none" | "film" | "camera";
  /** dim the backdrop slightly behind the subject for separation */
  separation?: boolean;
  /** when set, the subject is placed as a framed card instead of filling the frame */
  card?: { inset: number } | null;
  /**
   * Passport mode: the backdrop must be a *flat, true* colour, not a studio
   * set with a mood. No vignette, no separation falloff, no plate texture —
   * authorities reject photographs where the white is uneven, and a radial
   * darkening around the subject makes the corners grey. Also holds the frame
   * still while the cut-out is still forming, so the shutter can never catch
   * a room behind a white sweep.
   */
  plain?: boolean;
};

/**
 * Draw one frame: backdrop → subject (mask cut-out) → grade.
 * The subject is never mirrored here; preview mirroring is CSS-only so the
 * saved file is always true-to-life.
 */
/**
 * Scratch canvases are reused per size. renderFrame runs up to 30x a second on
 * a 1080-wide stage; allocating (and garbage collecting) two ~6 MB canvases per
 * frame is what makes a recording stutter. One canvas per role, resized only
 * when the target size actually changes.
 */
const scratchPool = new Map<string, HTMLCanvasElement>();

function borrow(role: string, w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  // Keyed by size as well as role: the live preview, a 1080 recording stage and
  // a 1600 still can all exist in one session, and letting them share a canvas
  // would make every call reallocate — the exact churn this pool avoids.
  const key = `${role}@${w}x${h}`;
  let c = scratchPool.get(key);
  if (!c) {
    // Keep the pool small; these are large bitmaps.
    if (scratchPool.size > 6) scratchPool.clear();
    c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    scratchPool.set(key, c);
  }
  return c;
}

export function renderFrame({
  ctx, w, h, video, backdrop, mask, face, framing, showRaw, grade = "none", separation = true, card = null,
  plain = false,
}: RenderArgs) {
  const vw = video instanceof HTMLVideoElement ? video.videoWidth || 1280 : video.width;
  const vh = video instanceof HTMLVideoElement ? video.videoHeight || 720 : video.height;
  const g = computeGeometry(vw, vh, w / h, face, framing);

  // 1. run the camera into a scratch buffer at target size
  const scratch = borrow("scratch", w, h);
  if (!scratch) return;
  const sctx = scratch.getContext("2d");
  if (!sctx) return;
  sctx.clearRect(0, 0, w, h);
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(video, g.sx, g.sy, g.sw, g.sh, 0, 0, w, h);

  // 2. cut the subject out with the segmentation mask
  if (mask && backdrop && !showRaw) {
    // the mask covers the *whole* video frame, so mirror the crop maths of g
    const mw = mask.width, mh = mask.height;
    const msx = (g.sx / vw) * mw;
    const msy = (g.sy / vh) * mh;
    const msw = (g.sw / vw) * mw;
    const msh = (g.sh / vh) * mh;

    const cut = borrow("cut", w, h);
    const cctx = cut?.getContext("2d") ?? null;
    if (cut && cctx) {
      cctx.clearRect(0, 0, w, h);

      /*
       * Soften the MATTE, then cut — never soften the cut.
       *
       * The old order put the blur filter on the destination-in draw itself,
       * which does not feather the mask: it averages the subject with
       * whatever sat behind it. On a white paper that left a grey halo of
       * bedroom around the head — the opposite of "evenly lit, no shadows".
       * Blurring the matte instead gives a clean, natural edge and keeps the
       * paper beyond it perfectly flat.
       */
      const soft = borrow("matte", w, h);
      const smctx = soft?.getContext("2d") ?? null;
      let matte: CanvasImageSource | null = null;
      if (soft && smctx) {
        smctx.clearRect(0, 0, w, h);
        smctx.imageSmoothingQuality = "high";
        /*
         * destination-in keeps the subject by the mask's ALPHA, so every mask
         * producer must hand us a white subject on a transparent field. They
         * used to hand us an opaque white-on-black bitmap instead, whose alpha
         * is 255 everywhere — nothing was ever cut out.
         */
        smctx.drawImage(mask, msx, msy, msw, msh, 0, 0, w, h);
        matte = soft;
      }

      cctx.drawImage(scratch, 0, 0);
      cctx.globalCompositeOperation = "destination-in";
      cctx.imageSmoothingQuality = "high";
      if (matte) {
        cctx.filter = "blur(0.8px)";
        cctx.drawImage(matte, 0, 0);
        cctx.filter = "none";
      }
      cctx.globalCompositeOperation = "source-over";

      // 3. backdrop
      if (backdrop) {
        if (plain) flatFill(ctx, w, h, backdrop.base);
        else paintBackdrop(ctx, w, h, backdrop);
      }
      if (separation && !plain && backdrop) {
        const sep = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.18, w * 0.5, h * 0.5, w * 0.9);
        sep.addColorStop(0, "rgba(0,0,0,0)");
        sep.addColorStop(1, "rgba(0,0,0,0.16)");
        ctx.fillStyle = sep;
        ctx.fillRect(0, 0, w, h);
      }

      if (card) {
        // framed-card studio look: the cut-out sits on the painted set,
        // inset and vignetted so it reads as a print on a wall
        const inset = card.inset;
        const cw = w - inset * 2;
        const ch = h - inset * 2;
        ctx.save();
        ctx.shadowColor = "rgba(23,19,16,0.28)";
        ctx.shadowBlur = inset * 0.7;
        ctx.shadowOffsetY = inset * 0.25;
        ctx.fillStyle = "#000";
        roundedRect(ctx, inset, inset, cw, ch, Math.min(w, h) * 0.02);
        ctx.fill();
        ctx.restore();
        ctx.save();
        roundedRect(ctx, inset, inset, cw, ch, Math.min(w, h) * 0.02);
        ctx.clip();
        ctx.drawImage(cut, inset, inset, cw, ch);
        const vg = ctx.createRadialGradient(w / 2, h * 0.42, w * 0.2, w / 2, h / 2, w * 0.85);
        vg.addColorStop(0, "rgba(0,0,0,0)");
        vg.addColorStop(1, "rgba(0,0,0,0.22)");
        ctx.fillStyle = vg;
        ctx.fillRect(inset, inset, cw, ch);
        ctx.restore();
      } else {
        ctx.drawImage(cut, 0, 0);
      }
    } else {
      if (backdrop) {
        if (plain) flatFill(ctx, w, h, backdrop.base);
        else paintBackdrop(ctx, w, h, backdrop);
      }
      ctx.drawImage(scratch, 0, 0);
    }
  } else if (showRaw) {
    ctx.drawImage(scratch, 0, 0);
  } else if (plain && backdrop) {
    /*
     * A passport frame with no cut-out yet used to be composited as "camera at
     * 55% over the set" — a deliberate warm-up preview that is fine on a
     * photoshoot and unacceptable in a passport booth, because it prints the
     * room behind a white sweep. Hold the frame still instead: show the flat
     * backdrop with the subject faintly over it. The shutter stays locked on
     * the background check until a real mask arrives, so nothing untrue can be
     * exported.
     */
    flatFill(ctx, w, h, backdrop.base);
    ctx.globalAlpha = 0.2;
    ctx.drawImage(scratch, 0, 0);
    ctx.globalAlpha = 1;
  } else if (!backdrop) {
    // No backdrop at all: the clean camera. This is the passport path now.
    ctx.drawImage(scratch, 0, 0);
  } else {
    // masker not ready yet — show the camera over the set so the user
    // isn't staring at a frozen image while the model warms up
    paintBackdrop(ctx, w, h, backdrop);
    ctx.globalAlpha = 0.55;
    ctx.drawImage(scratch, 0, 0);
    ctx.globalAlpha = 1;
  }

  // 4. grade
  if (grade === "camera") {
    // Lift, contrast, saturation. One pass, cheap enough for 30fps.
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = "#f4ece2";
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    // Gentle S-curve via two soft overlays reads better than a filter string,
    // which Safari has historically ignored on canvas contexts.
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = 0.1;
    const sat = ctx.createLinearGradient(0, 0, 0, h);
    sat.addColorStop(0, "rgba(255,255,255,1)");
    sat.addColorStop(0.5, "rgba(128,128,128,1)");
    sat.addColorStop(1, "rgba(0,0,0,1)");
    ctx.fillStyle = sat;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (grade === "film") {
    const warm = ctx.createLinearGradient(0, 0, 0, h);
    warm.addColorStop(0, "rgba(255,214,164,0.05)");
    warm.addColorStop(1, "rgba(40,26,16,0.10)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);
    const vig = ctx.createRadialGradient(w / 2, h * 0.45, w * 0.25, w / 2, h * 0.5, w * 0.85);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Rounded-corner mask helper for export (studio cards, social crops). */
export function roundCorners(canvas: HTMLCanvasElement, radius: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const octx = out.getContext("2d");
  if (!octx) return canvas;
  roundedRect(octx, 0, 0, out.width, out.height, radius);
  octx.clip();
  octx.drawImage(canvas, 0, 0);
  return out;
}

/** Place the subject on a tinted studio card with a caption. */
export function composeCard(
  frame: HTMLCanvasElement,
  opts: { title: string; subtitle: string; accent: string },
): HTMLCanvasElement {
  const pad = Math.round(frame.width * 0.07);
  const foot = Math.round(frame.height * 0.16);
  const out = document.createElement("canvas");
  out.width = frame.width + pad * 2;
  out.height = frame.height + pad + foot;
  const ctx = out.getContext("2d");
  if (!ctx) return frame;
  ctx.fillStyle = "#f7f2ea";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(frame, pad, pad);
  // rule
  ctx.fillStyle = opts.accent;
  ctx.fillRect(pad, pad + frame.height + Math.round(foot * 0.24), Math.round(out.width * 0.16), 2);
  ctx.fillStyle = "#171310";
  ctx.font = `500 ${Math.round(out.width * 0.032)}px "Manrope Variable", system-ui, sans-serif`;
  ctx.fillText(opts.title, pad, pad + frame.height + Math.round(foot * 0.62));
  ctx.fillStyle = "rgba(23,19,16,0.55)";
  ctx.font = `400 ${Math.round(out.width * 0.022)}px "Manrope Variable", system-ui, sans-serif`;
  ctx.fillText(opts.subtitle, pad, pad + frame.height + Math.round(foot * 0.84));
  return out;
}
