"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ada, loadVoicePref, saveVoicePref, type VoicePref } from "@/lib/voice";
import { cn } from "@/lib/classes";

export type Cue = {
  id: string;
  /** spoken text — keep it short and conversational */
  line: string;
  /** optional display sub-line */
  note?: string;
};

type Props = {
  /** cues the coach will deliver in order; changing them restarts the session */
  cues: Cue[];
  /** live state summary, spoken on request */
  statusLine?: string;
  /** whether the camera is running (she waits politely until it is) */
  active: boolean;
  /** called when the user asks her to repeat the current cue */
  onCueChange?: (cue: Cue | null) => void;
  /** tells the studio whether to let her interrupt with corrections */
  onEnabledChange?: (enabled: boolean) => void;
  /**
   * Receives a function that silences the script immediately.
   *
   * The parent needs this because the script has no idea what the camera can
   * see. Only the studio knows when the posture has come good and the monologue
   * should get out of the way.
   */
  onYield?: (stop: () => void) => void;
  className?: string;
  compact?: boolean;
  /**
   * Speak, don't print.
   *
   * The script on screen was a caption track for the voice — useful when the
   * words had to be read, redundant when they are being spoken by a voice the
   * visitor can hear. On the passport stage this collapses her to a small
   * presence: the mark, the live level, and a mute. Nothing to read, so nothing
   * competing with the photograph.
   */
  silent?: boolean;
};

/**
 * Ada — the studio director.
 * Delivers a posture script with the browser's speech engine, honours
 * autoplay rules (needs one tap), shows the same words as captions, and lets
 * the visitor retime or mute her at any moment.
 */
/** Never let a missing cue list take the whole studio down with it. */
const EMPTY_CUES: Cue[] = [];

export default function AdaCoach({
  cues = EMPTY_CUES,
  statusLine,
  active,
  onCueChange,
  onEnabledChange,
  onYield,
  className,
  compact,
  silent = false,
}: Props) {
  const [pref, setPref] = useState<VoicePref>({ enabled: true, rate: 0.94, voiceURI: null });
  const [unlocked, setUnlocked] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(-1);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [supported, setSupported] = useState(false);
  const cancelRef = useRef(false);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  /**
   * Cues she has already said out loud this session, and — in particular —
   * the one a live posture correction has just paraphrased. Without this the
   * script loop walks straight into "now lift your chin" seconds after she
   * has already told you to lift your chin, which is what a repeating coach
   * sounds like.
   */
  const saidRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const v = ada();
    v.init();
    setSupported(v.supported());
    const stored = loadVoicePref();
    setPref(stored);
    onEnabledChange?.(stored.enabled);
    const load = () => setVoices(v.listVoices());
    load();
    const t = setTimeout(load, 600);
    return () => clearTimeout(t);
    // onEnabledChange is a notification only; re-running on every identity
    // change would re-init the speech engine mid-sentence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  useEffect(() => () => {
    cancelRef.current = true;
    clearTimers();
    ada().stop();
  }, [clearTimers]);

  const total = cues.length;

  const run = useCallback(
    async (from = 0) => {
      const v = ada();
      cancelRef.current = false;
      clearTimers();
      v.init();
      v.stop();
      // A run from the top is an explicit request to hear the whole script —
      // including anything she has already said. Only a *resumed* run keeps
      // the record, so resuming never replays a line you just heard.
      if (from === 0) saidRef.current.clear();
      setPlaying(true);
      setUnlocked(true);
      for (let i = from; i < cues.length; i++) {
        if (cancelRef.current) break;
        setIndex(i);
        onCueChange?.(cues[i]);
        /*
         * Someone else may have taken the microphone. A posture correction is
         * timed to what the visitor's body is doing right now, so it wins: the
         * script waits for her to finish rather than talking over her, then
         * moves on instead of repeating the line she just delivered.
         */
        if (v.speaking) {
          await new Promise<void>((r) => {
            const started = Date.now();
            const poll = () => {
              if (cancelRef.current || !ada().speaking || Date.now() - started > 8000) return r();
              timers.current.push(setTimeout(poll, 120));
            };
            timers.current.push(setTimeout(poll, 120));
          });
        }
        if (cancelRef.current) break;
        if (saidRef.current.has(cues[i].id)) continue;
        saidRef.current.add(cues[i].id);
        await v.speak(cues[i].line);
        if (cancelRef.current) break;
        // small breath between cues
        await new Promise<void>((r) => {
          const t = setTimeout(r, 420);
          timers.current.push(t);
        });
      }
      if (!cancelRef.current) {
        setPlaying(false);
        setIndex(-1);
      }
    },
    [cues, onCueChange, clearTimers],
  );

  /**
   * Silent mode has no play button, so she has to start herself.
   *
   * Collapsing the panel removed the only affordance that ever called `run(0)`,
   * which would have left her mute and invisible at once. The visitor's gesture
   * still happens — it is the click that turns the camera on — so the cue can
   * legitimately begin the moment there is a feed to talk about.
   */
  const startedRef = useRef(false);
  useEffect(() => {
    if (!silent || !active || startedRef.current) return;
    if (!pref.enabled || !supported) return;
    startedRef.current = true;
    void run(0);
  }, [silent, active, pref.enabled, supported, run]);

  /**
   * Stop the script dead.
   *
   * The cue script is a monologue — fifteen lines, nearly ninety seconds of
   * speech. While it is running it owns the microphone, so every posture
   * correction from the live checklist is dropped on the floor. A visitor whose
   * frame goes green is left listening to "move your hair away from your eyes"
   * with a locked shutter and no idea why.
   *
   * Live coaching outranks the script. When the studio has something specific
   * to say about the frame in front of it, it says it, and the monologue stops.
   */
  const stop = useCallback(() => {
    cancelRef.current = true;
    clearTimers();
    ada().stop();
    setPlaying(false);
    setIndex(-1);
  }, [clearTimers]);

  /*
   * Publish `stop` to the parent so live coaching can take the microphone.
   *
   * Deliberately after `stop` is defined and with `stop` in the deps: the
   * handle the studio holds must always be the current one, or a visitor can
   * be left with a "stop" that no longer stops anything.
   */
  useEffect(() => {
    if (silent) onYield?.(stop);
  }, [silent, onYield, stop]);

  const toggle = useCallback(() => {
    if (playing) {
      stop();
    } else {
      void run(0);
    }
  }, [playing, run, stop]);

  const setEnabled = (on: boolean) => {
    const next = { ...pref, enabled: on };
    setPref(next);
    saveVoicePref(next);
    ada().setEnabled(on);
    onEnabledChange?.(on);
    if (!on) stop();
  };

  const setRate = (r: number) => {
    const next = { ...pref, rate: r };
    setPref(next);
    saveVoicePref(next);
    ada().setRate(r);
  };

  const setVoice = (uri: string) => {
    const next = { ...pref, voiceURI: uri };
    setPref(next);
    saveVoicePref(next);
    ada().setVoice(uri);
  };

  const current = index >= 0 ? cues[index] : cues[0] ?? null;
  const displayLine = playing ? current?.line : cues[0]?.line ?? "Allow the camera and I'll talk you through it.";
  const progress = total ? ((index + 1) / total) * 100 : 0;

  const speakingBars = useMemo(
    () =>
      Array.from({ length: 5 }).map((_, i) => (
        <span
          key={i}
          className="inline-block w-[2px] rounded-full bg-current"
          style={{
            height: `${[9, 15, 11, 17, 8][i]}px`,
            animation: playing ? `lm-voice ${0.75 + i * 0.12}s ease-in-out infinite` : undefined,
            transformOrigin: "center",
          }}
        />
      )),
    [playing],
  );

  /*
   * Silent presence: she is in the room, but the room is a booth. A person, not
   * a panel — so there is no card, no caption, no script, no progress rail. Only
   * the mark, the speaking level and the one control that matters (mute).
   */
  if (silent) {
    return (
      <div className={cn("flex items-center gap-2.5", className)} title={supported ? "Ada is speaking the cues aloud" : "This browser has no speech engine, so Ada cannot speak"}>
        <div className="relative shrink-0">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-ink text-bone">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 3.5v8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="12" cy="12" r="4.4" stroke="currentColor" strokeWidth="1.5" />
              <path d="M6 20.5c1.4-2.4 3.4-3.6 6-3.6s4.6 1.2 6 3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-paper transition-colors",
              playing ? "bg-sage" : pref.enabled && supported ? "bg-brass" : "bg-ink/25",
            )}
            aria-hidden="true"
          />
        </div>

        <div className="flex items-center gap-1.5 text-brass-deep" aria-hidden="true">
          {playing ? <span className="flex items-end gap-[2px]">{speakingBars}</span> : <span className="text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-ink-mute">Ada</span>}
        </div>

        {/* Her words are spoken, not displayed. This label is the only text. */}
        <span className="sr-only" aria-live="polite">
          {playing && current ? current.line : ""}
        </span>

        <button
          type="button"
          onClick={() => setEnabled(!pref.enabled)}
          aria-pressed={pref.enabled}
          className={cn(
            "focus-ring ml-auto grid h-7 w-7 place-items-center rounded-full border transition-colors",
            pref.enabled ? "border-sage/40 bg-sage/10 text-sage" : "border-line text-ink-mute",
          )}
          title={pref.enabled ? "Mute Ada" : "Unmute Ada"}
        >
          {pref.enabled ? (
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 6v4h2.2L9 13V3L5.2 6H3Z" fill="currentColor" />
              <path d="M11.2 5.6a3.4 3.4 0 0 1 0 4.8M12.8 4a5.6 5.6 0 0 1 0 8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 6v4h2.2L9 13V3L5.2 6H3Z" fill="currentColor" />
              <path d="m11 6 3 4M14 6l-3 4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-line bg-paper shadow-soft",
        className,
      )}
    >
      <div className="flex items-start gap-3.5 p-4">
        <div className="relative shrink-0">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-ink text-bone">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 3.5v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M8.2 7.2v4M15.8 6v6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity=".55" />
              <circle cx="12" cy="12" r="4.4" stroke="currentColor" strokeWidth="1.4" />
              <path d="M6 20.5c1.4-2.4 3.4-3.6 6-3.6s4.6 1.2 6 3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-paper transition-colors",
              playing ? "bg-sage" : active ? "bg-brass" : "bg-ink/25",
            )}
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <p className="text-[0.8125rem] font-semibold tracking-[-0.01em]">Ada</p>
              <p className="text-[0.625rem] uppercase tracking-[0.16em] text-ink-mute">Studio director</p>
            </div>
            <div className="flex items-center gap-1.5 text-brass-deep">
              {playing && <span className="flex items-end gap-[2px]" aria-hidden="true">{speakingBars}</span>}
              <span className="text-[0.625rem] font-semibold tabular-nums">
                {playing ? `${index + 1}/${total}` : "VOICE"}
              </span>
            </div>
          </div>

          <p
            className={cn(
              "mt-1.5 text-[0.9375rem] leading-snug text-ink transition-opacity duration-300",
              playing && "font-medium",
            )}
            aria-live="polite"
          >
            {supported
              ? displayLine
              : "Your browser has no speech engine, but the full script is below — read it like a director's note."}
          </p>
          {current?.note && !compact && (
            <p className="mt-1 text-[0.75rem] leading-relaxed text-ink-mute">{current.note}</p>
          )}

          {!unlocked && supported && pref.enabled ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void run(0)}
                className="focus-ring inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-2 text-[0.75rem] font-semibold text-bone transition-colors hover:bg-ink-soft"
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M4 2.5 11 7l-7 4.5v-9Z" fill="currentColor" />
                </svg>
                Let Ada speak
              </button>
              <span className="text-[0.6875rem] text-ink-mute">Sound on. One tap, that's all.</span>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={toggle}
                disabled={!pref.enabled || !supported}
                className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[0.75rem] font-semibold text-ink transition-colors hover:border-brass hover:text-brass-deep disabled:opacity-45"
              >
                {playing ? (
                  <>
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="8" height="8" rx="1" /></svg>
                    Pause
                  </>
                ) : (
                  <>
                    <svg width="10" height="10" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="M4 2.5 11 7l-7 4.5v-9Z" /></svg>
                    {index >= 0 ? "Resume" : "Play cues"}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void run(Math.max(0, index))}
                disabled={!pref.enabled || !supported}
                className="focus-ring rounded-full border border-line px-3 py-1.5 text-[0.75rem] font-medium text-ink-mute transition-colors hover:border-brass hover:text-brass-deep disabled:opacity-45"
              >
                Repeat
              </button>
              {statusLine && (
                <button
                  type="button"
                  onClick={() => {
                    ada().init();
                    void ada().speak(statusLine);
                    setUnlocked(true);
                  }}
                  disabled={!pref.enabled || !supported}
                  className="focus-ring rounded-full border border-line px-3 py-1.5 text-[0.75rem] font-medium text-ink-mute transition-colors hover:border-brass hover:text-brass-deep disabled:opacity-45"
                >
                  Check my frame
                </button>
              )}
              <button
                type="button"
                onClick={() => setEnabled(!pref.enabled)}
                aria-pressed={pref.enabled}
                className={cn(
                  "focus-ring ml-auto grid h-7 w-7 place-items-center rounded-full border transition-colors",
                  pref.enabled ? "border-sage/40 bg-sage/10 text-sage" : "border-line text-ink-mute",
                )}
                title={pref.enabled ? "Mute Ada" : "Unmute Ada"}
              >
                {pref.enabled ? (
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M3 6v4h2.2L9 13V3L5.2 6H3Z" fill="currentColor" />
                    <path d="M11.2 5.6a3.4 3.4 0 0 1 0 4.8M12.8 4a5.6 5.6 0 0 1 0 8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                  </svg>
                ) : (
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M3 6v4h2.2L9 13V3L5.2 6H3Z" fill="currentColor" />
                    <path d="m11 6 3 4M14 6l-3 4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowSettings((s) => !s)}
                aria-expanded={showSettings}
                className="focus-ring grid h-7 w-7 place-items-center rounded-full border border-line text-ink-mute transition-colors hover:border-brass hover:text-brass-deep"
                title="Voice settings"
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M8 1.5v1.7M8 12.8v1.7M1.5 8h1.7M12.8 8h1.7M3.4 3.4l1.2 1.2M11.4 11.4l1.2 1.2M12.6 3.4l-1.2 1.2M4.6 11.4l-1.2 1.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* progress rail */}
      <div className="h-[2px] w-full bg-line/60" aria-hidden="true">
        <div
          className="h-full bg-brass transition-all duration-500"
          style={{ width: playing ? `${progress}%` : "0%" }}
        />
      </div>

      {showSettings && (
        <div className="border-t border-line bg-bone/60 p-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="ada-rate" className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-mute">
              Pace
            </label>
            <span className="text-[0.6875rem] tabular-nums text-ink-mute">{(pref.rate).toFixed(2)}×</span>
          </div>
          <input
            id="ada-rate"
            type="range"
            className="lm-range mt-2 w-full"
            min={0.7}
            max={1.25}
            step={0.01}
            value={pref.rate}
            onChange={(e) => setRate(Number(e.target.value))}
          />
          {voices.length > 0 && (
            <>
              <label htmlFor="ada-voice" className="mt-4 block text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-mute">
                Voice
              </label>
              <select
                id="ada-voice"
                value={pref.voiceURI ?? ""}
                onChange={(e) => setVoice(e.target.value)}
                className="mt-2 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[0.8125rem] text-ink focus-ring"
              >
                <option value="">Studio default</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} — {v.lang}
                  </option>
                ))}
              </select>
            </>
          )}
          <p className="mt-3 text-[0.6875rem] leading-relaxed text-ink-mute">
            Ada uses your device's speech engine. No audio is sent anywhere.
            {!supported && " Speech synthesis isn't available in this browser."}
          </p>
        </div>
      )}
    </div>
  );
}
