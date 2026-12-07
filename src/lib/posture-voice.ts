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
 *   2. The frame has gone quiet and compliant → confirm it.
 *   3. Nothing changed → stay silent. A director who narrates every frame is
 *      noise, and it masks the one instruction that mattered.
 *
 * Speech is rate-limited and interruptible so it can never stack up into a
 * queue of stale instructions about a frame that has already moved on.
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

/** Don't repeat the same instruction until this long has passed. */
const REPEAT_MS = 7000;
/** Global floor between spoken corrections — speech outlives the frame. */
const MIN_GAP_MS = 2600;
/** How long the frame must stay good before she confirms it. */
const CONFIRM_HOLD_MS = 1400;

export class PostureVoice {
  private lastAt = 0;
  private lastById = new Map<string, number>();
  private lastLine = "";
  private goodSince: number | null = null;
  private confirmed = false;
  /** set while the visitor has muted Ada */
  private muted = false;

  setMuted(v: boolean) {
    this.muted = v;
    if (v) this.reset();
  }

  reset() {
    this.lastAt = 0;
    this.lastById.clear();
    this.lastLine = "";
    this.goodSince = null;
    this.confirmed = false;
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
      return null;
    }
    if (this.muted) return null;
    const v = ada();
    if (!v.enabled || v.speaking) return null;

    const failing = checks.filter((c) => c.state === "fail");
    const pending = checks.filter((c) => c.state !== "idle");

    // 1 — a real failure outranks everything. Pick the heaviest one: it is the
    // instruction that unlocks the most of the checklist.
    if (failing.length) {
      this.goodSince = null;
      this.confirmed = false;
      const worst = [...failing].sort((a, b) => b.weight - a.weight)[0];
      return this.maybeSay(worst.id, worst.fix, now, 0);
    }

    // 2 — nothing failing. Confirm only once the picture has actually settled.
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

    const line = "That's it. Head straight, eyes level, shoulders square. Hold that and take the photograph.";
    const spoken = this.maybeSay("ready", line, now, MIN_GAP_MS);
    if (spoken) this.confirmed = true;
    return spoken;
  }

  private maybeSay(id: string, line: string, now: number, minGap: number): Spoken | null {
    if (!line) return null;
    if (now - this.lastAt < Math.max(MIN_GAP_MS, minGap)) return null;
    const seen = this.lastById.get(id) ?? 0;
    if (now - seen < REPEAT_MS) return null;
    // Same sentence twice in a row is a stuck record, not coaching.
    if (line === this.lastLine && now - this.lastAt < REPEAT_MS * 2) return null;

    this.lastAt = now;
    this.lastById.set(id, now);
    this.lastLine = line;
    try {
      void ada().speak(line);
    } catch {
      /* speech is a garnish — never let it break the checklist */
    }
    return { id, line, at: now };
  }
}
