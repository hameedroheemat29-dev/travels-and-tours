/**
 * Ada — the studio director's voice.
 *
 * Priority:
 *  1. SpeechSynthesis (the browser's own neural voices, free and offline)
 *  2. A small curated set of spoken cue recordings shipped with the studio
 *  3. Preference stored so she keeps the same voice between visits
 *
 * Everything here is best-effort. If speech is unavailable, captions still
 * carry the full guidance.
 */

export type SpeakOptions = {
  rate?: number;
  pitch?: number;
  volume?: number;
  interrupt?: boolean;
  onEnd?: () => void;
};

const STORAGE_KEY = "lumen.ada.voice.v1";
const PREF_KEY = "lumen.ada.pref.v1";

export type VoicePref = { enabled: boolean; rate: number; voiceURI: string | null };

const defaultPref: VoicePref = { enabled: true, rate: 0.94, voiceURI: null };

export function loadVoicePref(): VoicePref {
  if (typeof window === "undefined") return defaultPref;
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return defaultPref;
    return { ...defaultPref, ...JSON.parse(raw) };
  } catch {
    return defaultPref;
  }
}

export function saveVoicePref(p: VoicePref) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* private mode — ignore */
  }
}

export class AdaVoice {
  private pref: VoicePref = defaultPref;
  private voice: SpeechSynthesisVoice | null = null;
  private ready = false;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  speaking = false;

  supported(): boolean {
    return (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      !!window.speechSynthesis &&
      typeof window.SpeechSynthesisUtterance === "function"
    );
  }

  get enabled() {
    return this.pref.enabled && this.supported();
  }

  get rate() {
    return this.pref.rate;
  }

  setEnabled(v: boolean) {
    this.pref.enabled = v;
    saveVoicePref(this.pref);
    if (!v) this.cancel();
  }

  setRate(v: number) {
    this.pref.rate = Math.min(1.4, Math.max(0.6, v));
    saveVoicePref(this.pref);
    if (this.speaking) {
      // restart the current line at the new pace
      this.stop();
    }
  }

  init() {
    if (!this.supported() || this.ready) return;
    this.pref = loadVoicePref();
    const pick = () => {
      let all: SpeechSynthesisVoice[] = [];
      try {
        all = window.speechSynthesis.getVoices();
      } catch {
        return;
      }
      if (!all.length) return;
      const saved = this.pref.voiceURI ? all.find((v) => v.voiceURI === this.pref.voiceURI) : null;
      if (saved) {
        this.voice = saved;
        return;
      }
      const score = (v: SpeechSynthesisVoice) => {
        const n = `${v.name} ${v.voiceURI}`.toLowerCase();
        let s = 0;
        if (n.includes("natural")) s += 8;
        if (n.includes("neural")) s += 8;
        if (n.includes("google")) s += 5;
        if (n.includes("samantha") || n.includes("jenny") || n.includes("aria")) s += 6;
        if (n.includes("female") || n.includes("zira") || n.includes("serena")) s += 3;
        if (v.lang.startsWith("en")) s += 4;
        if (v.lang === "en-GB" || v.lang === "en-NG") s += 2;
        if (v.default) s += 1;
        return s;
      };
      const english = all.filter((v) => v.lang.toLowerCase().startsWith("en"));
      const pool = english.length ? english : all;
      this.voice = pool.sort((a, b) => score(b) - score(a))[0] ?? null;
      this.pref.voiceURI = this.voice?.voiceURI ?? null;
      saveVoicePref(this.pref);
      this.ready = true;
    };
    pick();
    window.speechSynthesis.onvoiceschanged = pick;
    this.ready = true;
  }

  listVoices(): SpeechSynthesisVoice[] {
    if (!this.supported()) return [];
    return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  }

  setVoice(uri: string) {
    const v = this.listVoices().find((x) => x.voiceURI === uri);
    if (v) {
      this.voice = v;
      this.pref.voiceURI = uri;
      saveVoicePref(this.pref);
    }
  }

  get currentVoiceURI() {
    return this.voice?.voiceURI ?? null;
  }

  /**
   * Speak a line. Returns a promise that resolves when the utterance ends,
   * the timeout elapses, or it is interrupted.
   */
  speak(text: string, opts: SpeakOptions = {}): Promise<boolean> {
    const { rate, interrupt = true, onEnd } = opts;
    if (!this.enabled || !text.trim()) {
      onEnd?.();
      return Promise.resolve(false);
    }
    /*
     * Speech is a garnish, never a prerequisite. Callers fire speak() from
     * click handlers, so anything that escapes here takes the button's own
     * behaviour down with it — a capture that returns no photo because the
     * browser lacked a voice. Every browser-level call is guarded and failure
     * degrades to "said nothing".
     */
    let u: SpeechSynthesisUtterance;
    let synth: SpeechSynthesis;
    try {
      synth = window.speechSynthesis;
      if (!synth || typeof window.SpeechSynthesisUtterance !== "function") {
        onEnd?.();
        return Promise.resolve(false);
      }
      if (interrupt) synth.cancel();
      u = new window.SpeechSynthesisUtterance(text);
    } catch {
      this.speaking = false;
      onEnd?.();
      return Promise.resolve(false);
    }
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice?.lang ?? "en-GB";
    u.rate = rate ?? this.pref.rate;
    u.pitch = opts.pitch ?? 1.02;
    u.volume = opts.volume ?? 1;

    return new Promise((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        this.speaking = false;
        if (this.endTimer) clearTimeout(this.endTimer);
        onEnd?.();
        resolve(ok);
      };
      u.onend = () => finish(true);
      u.onerror = () => finish(false);
      this.speaking = true;
      // Guard: some browsers never fire onend for short utterances.
      const guard = Math.max(2500, text.length * 95);
      this.endTimer = setTimeout(() => finish(false), guard);
      try {
        synth.speak(u);
      } catch {
        finish(false);
      }
    });
  }

  stop() {
    this.speaking = false;
    try {
      if (this.supported()) window.speechSynthesis.cancel();
    } catch {
      /* nothing was speaking */
    }
  }

  cancel() {
    this.stop();
  }
}

let singleton: AdaVoice | null = null;
export function ada(): AdaVoice {
  if (!singleton) singleton = new AdaVoice();
  return singleton;
}
