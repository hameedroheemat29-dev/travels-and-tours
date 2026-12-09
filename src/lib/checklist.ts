import { framingFor, type PortraitFormat } from "./studio";
import type { FaceSnapshot, LumaStats } from "./vision";

export type CheckState = "pass" | "warn" | "fail" | "idle";

export type Check = {
  id: string;
  label: string;
  state: CheckState;
  /** short measured value, e.g. "58% of frame" */
  value: string;
  /** plain-language instruction when it fails */
  fix: string;
  weight: number;
};

export type Checklist = {
  checks: Check[];
  score: number; // 0..100
  ready: boolean; // all mandatory checks pass
  blocking: Check[];
};

const P = (v: number) => `${Math.round(v * 100)}%`;

export function evaluateChecklist(
  spec: PortraitFormat,
  face: FaceSnapshot | null,
  luma: LumaStats | null,
  opts: {
    /**
     * null means the studio is not claiming a background at all — the clean
     * camera. In that case the background row is dropped rather than scored
     * against a paper the visitor never chose.
     */
    backdropIsCompliant: boolean | null;
    detectorReady: boolean;
    /**
     * The camera is too close to fit head-to-shoulders in the frame — the
     * designed crop is taller than the sensor can supply. Optional so callers
     * that do not compute geometry (tests, the imported-photo path) behave as
     * before.
     */
    tooClose?: boolean;
  },
): Checklist {
  const checks: Check[] = [];

  const faces = face?.faces ?? 0;

  checks.push({
    id: "one-face",
    label: "One face in frame",
    state: !opts.detectorReady ? "idle" : faces === 1 ? "pass" : "fail",
    value: !opts.detectorReady ? "detector loading" : faces === 0 ? "none" : `${faces} detected`,
    fix:
      faces === 0
        ? "Move into the frame — I need to see your whole face."
        : "Only one person may appear in an official photo. Ask others to step out.",
    weight: 3,
  });

  if (face?.headFraction != null) {
    const hf = face.headFraction;
    /*
     * There is no national band any more — the frame is a composition, and its
     * head size follows from how much body it shows. So the target is the
     * composition's own head fraction, with a tolerance either side: close
     * enough to move, and the head simply needs to be bigger or smaller in
     * shot.
     */
    const target = framingFor(spec).headFraction;
    const inRange = Math.abs(hf - target) <= 0.06;
    const near = Math.abs(hf - target) <= 0.11;
    checks.push({
      id: "head-size",
      label: "Head height on the grid",
      state: inRange ? "pass" : near ? "warn" : "fail",
      value: `${P(hf)} · target ${P(target)}`,
      fix:
        hf < target
          ? "Come a little closer, or raise the zoom, so your head fills more of the frame."
          : "Step back a little — your head is filling too much of the frame, and that crops the shoulders off.",
      weight: 3,
    });
  } else {
    checks.push({
      id: "head-size",
      label: "Head height on the grid",
      state: "idle",
      value: "waiting for face",
      fix: "Centre your face in the frame.",
      weight: 3,
    });
  }

  if (opts.tooClose) {
    /*
     * Standing too close is not a head-size problem, it is the reason the
     * frame cannot include the shoulders. Saying "come closer" here would be
     * exactly backwards, so it gets its own line and its own word.
     */
    /*
     * The crop is capped by the camera frame, so the head comes out larger than
     * the composition asks for and the frame ends up tighter than head-to-
     * shoulders. Shoulders usually still make it in — so this must NOT claim
     * they are missing. It says what is true: the frame is tight.
     */
    checks.push({
      id: "framing-distance",
      label: "Room to step back",
      state: "warn",
      value: "tight frame",
      fix: "Take a step back for the full head-and-shoulders frame — closer in, the camera runs out of room and crops tighter.",
      weight: 2,
    });
  }

  if (face?.eyeFromBottom != null) {
    const eye = face.eyeFromBottom;
    const target = framingFor(spec).eyeFromBottom;
    const diff = Math.abs(eye - target);
    checks.push({
      id: "eye-line",
      label: "Eye line on the guide",
      state: diff < 0.05 ? "pass" : diff < 0.09 ? "warn" : "fail",
      value: `${P(eye)} · target ${P(target)}`,
      fix:
        eye > target
          ? "Lower your chin a touch, or raise the camera to eye level."
          : "Lift your chin slightly — you're sitting too low in the frame.",
      weight: 2,
    });
  } else {
    checks.push({
      id: "eye-line",
      label: "Eye line on the guide",
      state: "idle",
      value: "waiting for face",
      fix: "Look straight into the lens.",
      weight: 2,
    });
  }

  if (face) {
    const off = Math.abs(face.offsetX);
    checks.push({
      id: "centred",
      label: "Head centred",
      state: off < 0.045 ? "pass" : off < 0.085 ? "warn" : "fail",
      value: off < 0.005 ? "centred" : `${Math.round(off * 100)}% off-centre`,
      fix:
        face.offsetX > 0
          ? "Shift a little to your left — you're right of the guide."
          : "Shift a little to your right — you're left of the guide.",
      weight: 2,
    });
  } else {
    checks.push({
      id: "centred",
      label: "Head centred",
      state: "idle",
      value: "waiting for face",
      fix: "Line your nose up with the centre guide.",
      weight: 2,
    });
  }

  if (luma) {
    const even = luma.faceSpread < 0.12;
    checks.push({
      id: "light-even",
      label: "Even light on the face",
      state: even ? "pass" : luma.faceSpread < 0.16 ? "warn" : "fail",
      value: luma.faceSpread < 0.12 ? "balanced" : luma.faceSpread < 0.16 ? "slightly uneven" : "uneven",
      fix:
        "One side of your face is brighter than the other. Turn towards the light, or soften the window behind you.",
      weight: 2,
    });

    const exposureOk = luma.faceMean > 0.34 && luma.faceMean < 0.82;
    checks.push({
      id: "exposure",
      label: "Exposure",
      state: exposureOk ? "pass" : luma.faceMean <= 0.34 || luma.faceMean >= 0.82 ? "warn" : "fail",
      value: `${P(luma.faceMean)} brightness`,
      fix:
        luma.faceMean > 0.82
          ? "You're a little hot — move away from the window or dim the lamp."
          : "You're underexposed. Face the light source, or add a lamp in front of you.",
      weight: 2,
    });

    if (opts.backdropIsCompliant !== null) {
      const bgPass = luma.bgNeutrality > 0.9;
      const bgOk = luma.bgNeutrality > 0.78;
      checks.push({
        id: "background",
        label: "Background compliance",
        state: !opts.backdropIsCompliant ? "warn" : bgPass ? "pass" : bgOk ? "warn" : "fail",
        value: opts.backdropIsCompliant
          ? bgPass
            ? "within range"
            : "close to the edge"
          : `${spec.backgroundLabel} preferred`,
        fix: `A passport wants a ${spec.backgroundLabel.toLowerCase()} background.`,
        weight: 1,
      });
    } else {
      /*
       * Clean-camera mode. The background is whatever the visitor is standing
       * in, and the studio says so plainly instead of pretending to measure a
       * paper it is not painting. It is guidance, not a blocker.
       */
      checks.push({
        id: "background",
        label: "Background plainly lit",
        /*
         * "warn" below the pass line, never "fail". The studio paints no
         * background, so there is nothing here the visitor is failing to do —
         * it can nudge the score and it can never block the shutter, because
         * a wall they cannot move must not be the reason a correct posture
         * goes unphotographed.
         */
        state: luma.bgNeutrality > 0.9 ? "pass" : "warn",
        value: luma.bgNeutrality > 0.9 ? "clean and even" : "busy behind you",
        fix: `Stand against a plain, evenly lit wall. A passport wants ${spec.backgroundLabel.toLowerCase()}, and the studio does not paint it for you — the camera shows exactly what is there.`,
        weight: 1,
      });
    }
  }

  const active = checks.filter((c) => c.state !== "idle");
  const earned = active.reduce((sum, c) => {
    const s = c.state === "pass" ? 1 : c.state === "warn" ? 0.55 : 0;
    return sum + s * c.weight;
  }, 0);
  const possible = active.reduce((sum, c) => sum + c.weight, 0) || 1;
  const score = Math.round((earned / possible) * 100);

  const blocking = checks.filter((c) => c.weight >= 3 && c.state === "fail");

  /*
   * Readiness is "nothing is actually wrong", not "the average is high enough".
   *
   * The score is a weighted average, and an average is the wrong instrument for
   * a gate. A realistic webcam frame — head slightly small, light slightly
   * uneven, a busy wall — scores 79 with *nothing failing at all*, so the old
   * rule `score >= 82` locked the shutter on a perfectly usable photograph.
   * Worse, every one of those was a warn, and Ada only speaks on a fail, so she
   * had nothing to say about it either: the visitor got a locked button, no
   * sentence, and no explanation. That is the "shutter stays locked and Ada
   * stops talking" report, exactly.
   *
   * A warn means "acceptable, could be better". Only a fail is a defect. So the
   * shutter opens when no check is failing, the face is present, and enough of
   * the frame is right that it is worth printing.
   */
  const failing = checks.filter((c) => c.state === "fail");
  const ready =
    faces === 1 &&
    blocking.length === 0 &&
    failing.length === 0 &&
    score >= 60;

  return { checks, score, ready, blocking };
}

export type ShootCheck = { label: string; value: string; state: "pass" | "warn" };

export function shootCoach(face: FaceSnapshot | null, luma: LumaStats | null): ShootCheck[] {
  const out: ShootCheck[] = [];
  if (face && face.faces > 0) {
    const off = Math.abs(face.offsetX);
    out.push({
      label: "Subject placement",
      value: off < 0.07 ? "on the thirds line" : off < 0.16 ? "nearly composed" : "off the mark",
      state: off < 0.16 ? "pass" : "warn",
    });
  }
  if (face && face.faces > 1) {
    out.push({ label: "Group", value: `${face.faces} people in frame`, state: "pass" });
  }
  if (luma) {
    out.push({
      label: "Light shape",
      value: luma.faceSpread < 0.13 ? "soft, even key" : luma.faceSpread < 0.2 ? "directional key" : "hard split light",
      state: "pass",
    });
    out.push({
      label: "Exposure",
      value: luma.faceMean > 0.3 && luma.faceMean < 0.85 ? "within range" : luma.faceMean <= 0.3 ? "underexposed" : "overexposed",
      state: luma.faceMean > 0.3 && luma.faceMean < 0.85 ? "pass" : "warn",
    });
  }
  return out;
}
