import type { Cue } from "@/components/ada-coach";

/**
 * Ada's posture scripts.
 * Short, spoken, director-style. Each cue is one idea so it can be delivered
 * at a natural pace and repeated without losing the thread.
 */

/**
 * Ada's passport script — short on purpose.
 *
 * This was fifteen lines and 226 words: nearly ninety seconds of speech before
 * she stopped talking. The visitor cannot hold a posture for a minute and a
 * half, and while she talks nothing else can — every correction the checklist
 * wanted to make was dropped because the microphone was busy.
 *
 * The script is now the four things that cannot be seen from the frame plus a
 * closing line, about twenty seconds. Everything specific ("lift your chin",
 * "step back") is said by the live coach, at the moment it is true, which is
 * both shorter and more useful than a list read out in advance.
 */
/**
 * Ada's passport script.
 *
 * Two versions of this have now been wrong in opposite directions.
 *
 * The first was fifteen lines and 226 words — about ninety seconds of speech.
 * Long enough that the visitor cannot hold the posture she is describing, and
 * while it played nothing else could talk: every live correction was dropped.
 *
 * The second was five lines and 50 words — short enough to be useless. It
 * stopped describing the things nobody can see for themselves, which is most of
 * what makes a passport photograph pass.
 *
 * This one carries the whole *static* brief — distance, head, shoulders,
 * expression, hair, glasses, light, background — as short spoken lines, and
 * leaves everything *situational* ("lift your chin", "step back") to the live
 * coach, which says it at the moment it is true about the actual frame. It is
 * roughly 25 seconds: long enough to be a brief, short enough to hold a
 * posture through, and it gets out of the way the moment the studio has
 * something more specific to say.
 */
export const passportCues: Cue[] = [
  {
    id: "frame",
    line: "Face the camera and take a step back — head and shoulders both in frame.",
    note: "Head to shoulders is a taller frame than a face alone, so it needs distance.",
  },
  {
    id: "shoulders",
    line: "Shoulders back and down, just relaxed.",
    note: "Square shoulders read as confidence on a biometric photo.",
  },
  {
    id: "head",
    line: "Head up, eyes level with the lens, no tilt.",
    note: "Both ears level. Imagine a book balanced on your head.",
  },
  {
    id: "expression",
    line: "Mouth closed, jaw relaxed, look straight in. No smile.",
    note: "The matcher wants your resting face.",
  },
  {
    id: "clear",
    line: "Glasses off, hair clear of your eyes and ears.",
    note: "Some authorities allow religious coverings if the full face shows.",
  },
  {
    id: "light",
    line: "Face the light, so both sides of your face are the same.",
    note: "Even light across both cheeks is the biggest single quality factor.",
  },
  {
    id: "background",
    line: "Stand against something plain behind you.",
    note: "The studio paints nothing — the camera shows the real room.",
  },
  {
    id: "hold",
    line: "When the frame is right I'll take it myself.",
    note: "No button to press. Just hold still for a moment.",
  },
];

export const shootCues = (occasionName: string): Cue[] => [
  {
    id: "intro",
    line: `Beautiful. ${occasionName} portrait. Let's warm up with one easy frame before we chase anything interesting.`,
    note: "The first frame is yours to make mistakes in. We delete nothing until you choose.",
  },
  {
    id: "light",
    line: "Find the light source. Turn your face slowly towards it until both cheeks feel equally bright.",
    note: "Watch the light-shape reading in your coach panel.",
  },
  {
    id: "posture",
    line: "Stand tall, shoulders back but not stiff. Let your hands be busy — pocket, hip, or clasped.",
    note: "Idle hands make a portrait feel unfinished.",
  },
  {
    id: "chin",
    line: "Now drop your chin a centimetre and look up at me through your lashes.",
    note: "This is the single most flattering angle for almost every face.",
  },
  {
    id: "move",
    line: "Give me a tiny movement — a turn, a laugh, a hand through your hair. Something true.",
    note: "Movement frames read as editorial; stillness reads as formal.",
  },
  {
    id: "capture",
    line: "That's the one. Hold it. When you're ready, take the frame.",
    note: "You can review and shoot again as many times as you like.",
  },
];

/**
 * Passport script when the visitor brought a photograph instead of sitting
 * for one.
 *
 * These are different jobs and used to share a script: standing "about an arm's
 * length from the camera" is meaningless advice about a file on a phone. Ada
 * now says which mode she is in out loud, so nobody wonders whether the studio
 * noticed the import.
 */
export const passportImportCues: Cue[] = [
  {
    id: "import-hello",
    line: "You've imported a photograph, so we're working with that instead of the camera. Let me read the frame.",
    note: "Your file is analysed on this device. Nothing is uploaded.",
  },
  {
    id: "import-crop",
    line: "Your head needs to sit on the gold grid. Use the zoom and the vertical nudge until it does.",
    note: "The checklist updates the moment the head height and eye line come into range.",
  },
  {
    id: "import-background",
    line: "One thing I can't fix in a photograph: the background. Whatever is behind you in the file is what the passport office will see.",
    note: "The studio doesn't paint a background over an imported photo — plain and evenly lit is what the authority wants.",
  },
  {
    id: "import-expression",
    line: "One thing I can't fix in a photograph: expression, glasses and shadows. Check those before you export.",
    note: "If your eyes are closed or you're smiling, a new photograph is quicker than an edit.",
  },
];

export const importCues: Cue[] = [
  {
    id: "import",
    line: "I'll work with the photo you brought. Let me read the light and the frame.",
    note: "An imported photo is analysed on-device, exactly like a live capture.",
  },
  {
    id: "crop",
    line: "If your head isn't the right size, use the zoom and nudge controls to seat it on the grid.",
    note: "The checklist updates as you move the frame.",
  },
  {
    id: "background",
    line: "Now choose a background. I'll cut you out cleanly, keeping your edges natural.",
    note: "Segmentation runs locally — the original file never leaves your device.",
  },
];

export const greeting = (name: string) => [
  {
    id: "hi",
    line: `Welcome to Lumen. I'm Ada, your studio director. ${name}`,
    note: "You can mute me at any time and read the same script in the captions.",
  },
];
