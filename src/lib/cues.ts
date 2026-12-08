import type { Cue } from "@/components/ada-coach";

/**
 * Ada's posture scripts.
 * Short, spoken, director-style. Each cue is one idea so it can be delivered
 * at a natural pace and repeated without losing the thread.
 */

export const passportCues: Cue[] = [
  {
    id: "frame",
    line: "Let's set your frame. Face the camera and take a step back — far enough that your head, neck and shoulders are all in view.",
    /*
     * This used to say "about an arm's length away", which was right when the
     * frame was a tight head crop and is wrong now: at arm's length the camera
     * cannot fit head-to-shoulders and crops tighter than the guide promises.
     * The whole point of Request 12 is the body, so the first instruction has
     * to be the one that makes room for it.
     */
    note: "Head to shoulders is a taller frame than a face alone, so it needs more distance, not less.",
  },
  {
    id: "shoulders",
    line: "Roll your shoulders back and down. Let your arms hang naturally.",
    note: "Square shoulders read as confidence on a biometric photo.",
  },
  {
    id: "head",
    line: "Bring your head upright, level with the camera. No tilt, no turn.",
    note: "Both ears should be level. Imagine a book balanced on your head.",
  },
  {
    id: "chin",
    line: "Lift your chin just slightly, until your eye line sits on the gold guide.",
    note: "The eye line must fall inside the shaded band on the right.",
  },
  {
    id: "expression",
    line: "Close your mouth, relax your jaw, and look straight into the lens. A neutral expression.",
    note: "No smile for official documents — the biometric matcher needs your resting face.",
  },
  {
    id: "hair",
    line: "Move any hair away from your eyes, eyebrows, cheeks and ears.",
    note: "For some authorities, religious head coverings are permitted if the full face is visible.",
  },
  {
    id: "glasses",
    line: "If you're wearing glasses, take them off. Hats and headphones too.",
    note: "Nigeria, the US and the UK all reject eyewear in passport photos.",
  },
  {
    id: "light",
    line: "Face the light. If one side of your face is darker, turn a little towards the window.",
    note: "Even light across both cheeks is the single biggest quality factor.",
  },
  {
    id: "background",
    line: "Now the wall behind you. Stand against something plain, with nothing bright or busy in the frame.",
    note: "The studio paints nothing — the camera shows the real room, so the room has to be right. Keep your distance from the lens; the wall can be a couple of steps behind you.",
  },
  {
    id: "hold",
    line: "Good. Hold that posture and stay still — when the checklist goes green I'll take the photograph myself.",
    note: "You can always take it yourself with the shutter button.",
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
