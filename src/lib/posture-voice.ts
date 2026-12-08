/**
 * Ada speaks when your posture changes.
 *
 * The cue script is a monologue on a timer — she talks whether or not you have
 * moved. This is the opposite: it watches the live checklist and only opens
 * its mouth when something actually changes for the worse (or when the frame
 * finally comes good).
 *
 * Three jobs, in priority order:
 *   1. A check just failed and is worth a correction → say the fix.
 *   2. The frame has gone quiet and compliant → confirm it, once.
 *   3. Nothing changed → stay silent. A director who narrates every frame is
 *      noise, and it masks the one instruction that mattered.
 *
 * Why this is harder than a rate limit
 * ------------------------------------
 * A webcam checklist is noisy. A single check can flicker pass/fail/pass
 * inside half a second while the person is holding perfectly still, and two
 * faults can take turns being "the worst one". A model built on "say the
 * current worst fix every N seconds" therefore says the same sentence over
 * and over, which is exactly what a stuck record sounds like.
 *
 * So corrections are treated as a *lesson*, not a status readout:
 *   - Each check gets one reminder, ever, and a second only if you have
 *     genuinely had a go at it in between and it came back.
 *   - A fault must be seen on two consecutive observations before it counts,
 *     so a single bad frame cannot trigger a sentence.
 *   - She speaks at most once every few seconds, and never while speaking.
 *   - A check that has been corrected is not re-taught for a long while.
 * The practical result: hold a bad posture and she tells you once, then lets
 * you fix it. Fix it, break it again, and she will tell you again.
 */

import { ada } from "./voice";
import type { Check } from "./checklist";

type Spoken = {
  /** check id that produced the line */
  id: string;
  /** what she said */
  line: string;
  at: number;
};

/** Global floor between spoken corrections — speech outlives the frame. */
const MIN_GAP_MS = 4000;
/** How long the frame must stay good before she confirms it. */
const CONFIRM_HOLD_MS = 1400;
/** A fault must persist this long before it earns a sentence. */
const CONFIRM_FAULT_MS = 350;
/**
 * How long a corrected check stays quiet. If you fix your chin and it slips
 * again ten seconds later, you almost certainly felt it — reminding you is
 * nagging, not coaching.
 */
const RELEARN_MS = 45000;
/**
 * How long a check must be clean before a fresh fault on the same check counts
 * as a new mistake rather than the same one still being dragged around.
 */
const CLEARED_MS = 1200;
/** A check gets one opening instruction, then at most one reminder. */
const MAX_SAY_PER_CHECK = 2;

type CheckMemory = {
  /** ms of the last time she spoke this check's fix */
  saidAt: number;
  /** how many times she has spoken it */
  said: number;
  /** ms it last looked clean (null = never seen clean) */
  cleanAt: number | null;
  /** how long the current failing run has lasted, ms */
  failingSince: number | null;
};

export class PostureVoice {
  private lastAt = 0;
  private lastLine = "";
  private goodSince: number | null = null;
  private confirmed = false;
  private memory = new Map<string, CheckMemory>();
  /** set while the visitor has muted Ada */
  private muted = false;

  setMuted(v: boolean) {
    this.muted = v;
    if (v) this.reset();
  }

  reset() {
    this.lastAt = 0;
    this.lastLine = "";
    this.goodSince = null;
    this.confirmed = false;
    this.memory.clear();
  }

  private remember(id: string): CheckMemory {
    let m = this.memory.get(id);
    if (!m) {
      m = { saidAt: 0, said: 0, cleanAt: null, failingSince: null };
      this.memory.set(id, m);
    }
    return m;
  }

  /**
   * Feed the current checklist on every frame.
   * Returns the line it decided to speak, or null when it stayed quiet —
   * which is most of the time, by design.
   */
  observe(checks: Check[], opts: { active: boolean; now?: number }): Spoken | null {
    const now = opts.now ?? Date.now();
    if (!opts.active) {
      // camera off — forget the hold timers so a fresh session starts clean
      this.goodSince = null;
      this.confirmed = false;
      for (const m of this.memory.values()) {
        m.failingSince = null;
        m.cleanAt = null;
      }
      return null;
    }
    if (this.muted) return null;
    const v = ada();
    if (!v.enabled || v.speaking) return null;

    const failing = checks.filter((c) => c.state === "fail");
    const pending = checks.filter((c) => c.state !== "idle");

    // Track the runs: a fault has to last a moment to be worth a sentence,
    // and a check has to be clean for a while to count as "you fixed that".
    for (const c of checks) {
      if (c.state === "idle") continue;
      const m = this.remember(c.id);
      if (c.state === "fail") {
        if (m.failingSince === null) m.failingSince = now;
      } else {
        if (m.failingSince !== null) {
          m.failingSince = null;
          m.cleanAt = now;
        } else if (m.cleanAt === null) {
          m.cleanAt = now;
        }
      }
    }

    // 1 — a real failure outranks everything. Pick the heaviest one: it is the
    // instruction that unlocks the most of the checklist.
    if (failing.length) {
      this.goodSince = null;
      this.confirmed = false;
      const worst = [...failing].sort((a, b) => b.weight - a.weight)[0];
      const m = this.remember(worst.id);
      if (m.failingSince !== null && now - m.failingSince < CONFIRM_FAULT_MS) return null;
      return this.maybeSay(worst.id, worst.fix, now);
    }

    // 2 — nothing failing. Confirm only once the picture has actually settled,
    // and only once per settled run: she is not a metronome.
    if (!pending.length) return null;
    const allGood = pending.every((c) => c.state === "pass");
    if (!allGood) {
      this.goodSince = null;
      return null;
    }
    if (this.confirmed) return null;

    if (this.goodSince === null) {
      this.goodSince = now;
      return null;
    }
    if (now - this.goodSince < CONFIRM_HOLD_MS) return null;

    /*
     * The confirmation has to match what the studio actually does next. It
     * used to end with "and take the photograph" — instructions for a shutter
     * the visitor no longer has to press, and a way to talk someone out of
     * holding still at exactly the moment holding still is what earns the
     * frame.
     */
    const line =
      "That's it. Head straight, eyes level, shoulders square. Hold still — I'll take it.";
    if (now - this.lastAt < MIN_GAP_MS) return null;
    if (line === this.lastLine && now - this.lastAt < RELEARN_MS) return null;

    this.lastAt = now;
    this.lastLine = line;
    this.say(line);
    this.confirmed = true;
    return { id: "ready", line, at: now };
  }

  /**
   * Decide whether this check still deserves a sentence.
   *
   * The whole point: an instruction is delivered, then it is the visitor's
   * turn. She waits. Only a visitor who has actually had a go at it — the
   * check went clean for a beat — earns a second reminder.
   */
  private maybeSay(id: string, line: string, now: number): Spoken | null {
    if (!line) return null;
    if (now - this.lastAt < MIN_GAP_MS) return null;
    // Same sentence twice within a breath is a stuck record, not coaching.
    if (line === this.lastLine && now - this.lastAt < MIN_GAP_MS * 2) return null;

    const m = this.remember(id);

    // Already said it? Only say it again if they tried and it came back.
    if (m.said >= 1) {
      if (m.said >= MAX_SAY_PER_CHECK) return null;
      const engaged = m.cleanAt !== null ? now - m.cleanAt >= CLEARED_MS : false;
      const stale = now - m.saidAt >= RELEARN_MS;
      if (!(engaged && stale)) return null;
    }

    m.said += 1;
    m.saidAt = now;
    this.lastAt = now;
    this.lastLine = line;
    this.say(line);
    return { id, line, at: now };
  }

  private say(line: string) {
    try {
      void ada().speak(line);
    } catch {
      /* speech is a garnish — never let it break the checklist */
    }
  }
}
