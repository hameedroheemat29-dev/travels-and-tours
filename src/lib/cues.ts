import type { Cue } from "@/components/ada-coach";

/**
 * Ada's posture scripts.
 * Short, spoken, director-style. Each cue is one idea so it can be delivered
 * at a natural pace and repeated without losing the thread.
 */

export const passportCues: Cue[] = [
  {
    id: "frame",
    line: "Let's set your frame. Sit or stand facing the camera, about an arm's length away.",
    note: "An arm's length gives the lens room to read your head height correctly.",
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
    id: "hold",
    line: "Hold that. Perfect. When the checklist turns green, tap the shutter.",
    note: "The shutter only unlocks when the measurements pass.",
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
