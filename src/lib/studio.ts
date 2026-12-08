/**
 * Lumen Studio — content & specification layer.
 * Passport dimensions follow ICAO 9303 / issuing-authority public guidance.
 * Always confirm with the issuing authority before submitting.
 */

export type BgColor = "white" | "offwhite" | "lightgrey" | "cream" | "blue";

export type PassportSpec = {
  id: string;
  country: string;
  flag: string;
  document: string;
  widthMM: number;
  heightMM: number;
  dpi: number;
  pxW: number;
  pxH: number;
  headMin: number; // head height as fraction of image height
  headMax: number;
  eyeFromBottom: number; // fraction, centre of eyes measured from bottom
  background: BgColor;
  backgroundLabel: string;
  glasses: "not allowed" | "allowed (no glare)";
  expression: string;
  notes: string[];
  accent: string;
};

/**
 * How far below the eyes the chin sits, in head-heights.
 *
 * MediaPipe's box ends at the chin and the eyes are 0.42 of the way down it,
 * so 0.58 of a box remains. A whole head is 1.35 boxes: the 0.35 of crown
 * above the box plus the box. Hence 0.58 / 1.35 = 0.4296.
 */
const EYE_TO_CHIN_HEADS = 0.58 / 1.35;

/**
 * Everything a passport crop needs, derived from the authority's own numbers.
 *
 * Getting this wrong is what made the frame stop at the chin for months, so
 * the whole thing is computed in one place rather than typed into seven specs.
 *
 * A passport crop is pinned by two things at once: the head is `h` of the
 * frame height, and the eye line is `e` of the *bottom* of the frame. Once
 * both are fixed, so is everything else:
 *
 *   eye sits (1 - e) of the frame from the top
 *   the chin sits EYE_TO_CHIN head-heights below the eye
 *   so the chin is at (1 - e) + EYE_TO_CHIN·h from the top
 *   and everything below it is:   e/h - EYE_TO_CHIN
 *
 * EYE_TO_CHIN is 0.58 / 1.35, not 0.42 / 1.35. The eye is 0.42 of the way
 * down the *box*, so what remains between the eye and the chin is 0.58 of a
 * box — and a head is 1.35 boxes (0.35 of crown above the box plus the box).
 * Getting that ratio wrong is a 0.12 head-height error, which is the whole
 * difference between the frame reaching the chest and stopping at the neck.
 *
 * That makes the head size the only real choice, and it is a trade:
 *
 *   head at the TOP of the band (69%)  -> 0.44 head-heights of chest: chin
 *                                          and a sliver of neck
 *   head at the MIDDLE (59.5%)         -> 0.58: the collarbone
 *   head at the BOTTOM (50%)           -> 0.77: the upper chest
 *
 * The owner asked for a frame that runs "from head to chest", so this takes
 * the bottom of the band — the largest crop the authority allows — with a
 * small margin so detector noise cannot push the head under `headMin` and
 * flip a correct picture to failing. Asking for a full 1.45 head-heights
 * would need the eye line down at 38% of the frame, which is a waist-up
 * portrait and is not what these authorities accept.
 *
 * So the chest is not a knob to be turned — it is what the band and the eye
 * line leave behind, and the studio shows all of it rather than cropping it
 * away. `headFraction` uses the middle of the band because that is the
 * composition the photographer would actually choose; a value at either edge
 * would flip between pass and fail on detector noise.
 *
 * If this and the band ever disagree, the band wins on screen and the
 * checklist says so — the numbers here only decide the crop.
 */
export type PassportFraming = {
  /** head height as a fraction of the frame — middle of the authority band */
  headFraction: number;
  /** eye line as a fraction from the bottom of the frame */
  eyeFromBottom: number;
  /** head-heights of body that fall below the chin, all of it */
  chestBelowChin: number;
};

/**
 * How far above `headMin` to frame, as a fraction of the band.
 *
 * Zero would be the most generous frame possible and also the most fragile:
 * the head would sit exactly on the lower edge of what the authority accepts,
 * so a centimetre of movement would put it out of range. 0.18 of the band
 * (about 3.5 percentage points for Nigeria) costs almost nothing in chest and
 * leaves the head comfortably inside.
 */
const BAND_SAFETY = 0.18;

export function framingFor(spec: PassportSpec): PassportFraming {
  const span = Math.max(0, spec.headMax - spec.headMin);
  const headFraction = Math.max(
    0.3,
    Math.min(0.85, spec.headMin + span * BAND_SAFETY),
  );
  const eyeFromBottom = Math.max(0.3, Math.min(0.85, spec.eyeFromBottom));
  return {
    headFraction,
    eyeFromBottom,
    chestBelowChin: Math.max(0, eyeFromBottom / headFraction - EYE_TO_CHIN_HEADS),
  };
}

export const passportSpecs: PassportSpec[] = [
  {
    id: "ng",
    country: "Nigeria",
    flag: "🇳🇬",
    document: "Passport",
    widthMM: 35,
    heightMM: 45,
    dpi: 300,
    pxW: 413,
    pxH: 531,
    headMin: 0.5,
    headMax: 0.69,
    eyeFromBottom: 0.6,
    background: "white",
    backgroundLabel: "Pure white",
    glasses: "not allowed",
    expression: "Neutral, mouth closed, both eyes open",
    notes: [
      "NIS portal accepts 600 × 800 px uploads up to 2 MB.",
      "Pure white backdrop — off-white and light blue are rejected.",
      "Glasses, hats and headphones are not permitted.",
      "Print two copies; adults need a guarantor endorsement on the reverse.",
    ],
    accent: "#5c6a58",
  },
  {
    id: "us",
    country: "United States",
    flag: "🇺🇸",
    document: "Passport",
    widthMM: 51,
    heightMM: 51,
    dpi: 300,
    pxW: 600,
    pxH: 600,
    headMin: 0.5,
    headMax: 0.69,
    eyeFromBottom: 0.56,
    background: "white",
    backgroundLabel: "White or off-white",
    glasses: "not allowed",
    expression: "Neutral, mouth closed, no smile",
    notes: [
      "Square 2 × 2 in (51 × 51 mm) image.",
      "Head measured chin to crown must be 1–1 3/8 in.",
      "Taken within the last 6 months.",
      "Everyday glasses must be removed.",
    ],
    accent: "#3e5b7a",
  },
  {
    id: "uk",
    country: "United Kingdom",
    flag: "🇬🇧",
    document: "Passport",
    widthMM: 35,
    heightMM: 45,
    dpi: 300,
    pxW: 413,
    pxH: 531,
    headMin: 0.64,
    headMax: 0.78,
    eyeFromBottom: 0.6,
    background: "lightgrey",
    backgroundLabel: "Plain light grey or cream",
    glasses: "allowed (no glare)",
    expression: "Neutral, mouth closed",
    notes: [
      "Plain light-coloured background — not white and not patterned.",
      "Head must fill between 29 mm and 34 mm of the frame height.",
      "No head coverings unless worn for religious or medical reasons.",
      "Digital or printed applications use the same composition.",
    ],
    accent: "#4a4f63",
  },
  {
    id: "ca",
    country: "Canada",
    flag: "🇨🇦",
    document: "Passport",
    widthMM: 50,
    heightMM: 70,
    dpi: 300,
    pxW: 591,
    pxH: 827,
    headMin: 0.44,
    headMax: 0.51,
    eyeFromBottom: 0.55,
    background: "white",
    backgroundLabel: "Plain white or light coloured",
    glasses: "not allowed",
    expression: "Neutral, mouth closed",
    notes: [
      "Print size 50 × 70 mm — the tallest of the common formats.",
      "Face must be 31 mm to 36 mm from chin to crown.",
      "Photo must be taken within the last 12 months.",
      "Back of one photo must carry the photographer's details.",
    ],
    accent: "#9b3a34",
  },
  {
    id: "eu",
    country: "Schengen",
    flag: "🇪🇺",
    document: "Visa",
    widthMM: 35,
    heightMM: 45,
    dpi: 300,
    pxW: 413,
    pxH: 531,
    headMin: 0.7,
    headMax: 0.8,
    eyeFromBottom: 0.6,
    background: "offwhite",
    backgroundLabel: "Plain light background",
    glasses: "allowed (no glare)",
    expression: "Neutral, mouth closed",
    notes: [
      "Head length 32–36 mm, measured chin to crown.",
      "Face must occupy 70–80% of the image height.",
      "No thick frames or tinted lenses.",
      "Photo age must be under 6 months.",
    ],
    accent: "#2f4a7a",
  },
  {
    id: "cn",
    country: "China",
    flag: "🇨🇳",
    document: "Visa",
    widthMM: 33,
    heightMM: 48,
    dpi: 300,
    pxW: 390,
    pxH: 567,
    headMin: 0.58,
    headMax: 0.7,
    eyeFromBottom: 0.6,
    background: "white",
    backgroundLabel: "White",
    glasses: "not allowed",
    expression: "Neutral, mouth closed",
    notes: [
      "33 × 48 mm visa format — narrower than ICAO standard.",
      "Head width 15–22 mm, head length 28–33 mm.",
      "Digital uploads are commonly requested at 354 × 472 px.",
      "No smile, no visible teeth.",
    ],
    accent: "#8d2f2f",
  },
  {
    id: "in",
    country: "India",
    flag: "🇮🇳",
    document: "Passport",
    widthMM: 51,
    heightMM: 51,
    dpi: 300,
    pxW: 600,
    pxH: 600,
    headMin: 0.5,
    headMax: 0.69,
    eyeFromBottom: 0.58,
    background: "white",
    backgroundLabel: "White",
    glasses: "not allowed",
    expression: "Neutral, mouth closed",
    notes: [
      "Square 2 × 2 in format for the passport portal.",
      "Face must be centred with both ears visible.",
      "No shadows on the face or behind the head.",
      "Signature scan is required alongside the photograph.",
    ],
    accent: "#b1662c",
  },
];

export const bgSwatch: Record<BgColor, string> = {
  white: "#ffffff",
  offwhite: "#f3f0ea",
  lightgrey: "#d9d9db",
  cream: "#efe6d6",
  blue: "#dbe7f2",
};

export type Occasion = {
  id: string;
  name: string;
  kicker: string;
  blurb: string;
  image: string;
  palette: string[];
  dress: string;
  recommended: string[];
  poses: string[];
  signature: string;
  accent: string;
};

export const occasions: Occasion[] = [
  {
    id: "wedding",
    name: "Wedding",
    kicker: "Two people, one frame",
    blurb:
      "Ivory, candlelight and a little stillness. We photograph couples the way a cinematographer would light them — soft key, warm falloff, and room to breathe.",
    image: "/img/occasion-wedding.jpg",
    palette: ["#f7f2ea", "#d8b47c", "#a97b3f", "#3b2d23"],
    dress: "Bridal gown, tuxedo or traditional agbada",
    recommended: ["ivory-sweep", "candlelight", "terracotta"],
    poses: [
      "Turn your shoulders towards each other, foreheads almost touching.",
      "Hands together, look down at the bouquet — soften your eyes.",
      "Now both of you look straight into my lens.",
      "One real laugh. Forget the camera is here.",
    ],
    signature: "Forehead to forehead, eyes level",
    accent: "#a97b3f",
  },
  {
    id: "birthday",
    name: "Birthday",
    kicker: "Confetti, gold, joy",
    blurb:
      "Movement is welcome. Confetti, a satin slip, a laugh that escapes. This is the portrait you post and the one you print.",
    image: "/img/occasion-birthday.jpg",
    palette: ["#b0502f", "#d8b47c", "#f7f2ea", "#5a2218"],
    dress: "Satin, sequin or your favourite party look",
    recommended: ["terracotta", "gold-hour", "confetti"],
    poses: [
      "Hand up to your cheek, chin tipped just slightly down.",
      "Give me the laugh you'd give your best friend.",
      "Twist your shoulders a quarter turn and look back at me.",
      "Hold that — eyes bright, big energy.",
    ],
    signature: "Laughing, hand at the cheek",
    accent: "#b0502f",
  },
  {
    id: "corporate",
    name: "Corporate",
    kicker: "The headshot that opens doors",
    blurb:
      "Clean light, honest skin, zero drama. LinkedIn, board bio or annual report — lit to read as confident and unmistakably you.",
    image: "/img/occasion-corporate.jpg",
    palette: ["#3c4043", "#efe6d6", "#8a6130", "#1e2022"],
    dress: "Tailored jacket, collared shirt",
    recommended: ["graphite", "bone-paper", "sage"],
    poses: [
      "Arms folded, weight on your back foot.",
      "Chin level, eyes to the lens, a hint of a smile.",
      "Turn your body ten degrees away, face me fully.",
      "Relax the shoulders down and back.",
    ],
    signature: "Arms folded, chin level",
    accent: "#4a4f53",
  },
  {
    id: "milestone",
    name: "Milestone",
    kicker: "Graduation & achievement",
    blurb:
      "The cap, the gown, the thing you worked for. Deep green and gold, lit like a cover story.",
    image: "/img/occasion-milestone.jpg",
    palette: ["#1f3b2e", "#d8b47c", "#f7f2ea", "#101d16"],
    dress: "Gown, sash, kufi or ceremonial dress",
    recommended: ["sage", "forest", "ivory-sweep"],
    poses: [
      "Hold the certificate at your chest with both hands.",
      "Chin up a touch — you earned this.",
      "Look off-camera for the second frame.",
      "Give me one proud, quiet expression.",
    ],
    signature: "Certificate held at the chest",
    accent: "#2f5742",
  },
  {
    id: "family",
    name: "Family",
    kicker: "Everyone in the same light",
    blurb:
      "The group portrait that survives the group chat. Coordinated tones, real laughter, and nobody blinking.",
    image: "/img/occasion-family.jpg",
    palette: ["#e8dcc8", "#c8a878", "#7c6a55", "#3b352d"],
    dress: "Coordinated neutrals or matching fabrics",
    recommended: ["bone-sweep", "sand", "warm-ivory"],
    poses: [
      "Gather close — shoulders overlapping.",
      "Parents, bring the children in tight.",
      "Everybody look at me on three.",
      "Now all together: laugh.",
    ],
    signature: "Shoulders overlapping, laughter",
    accent: "#9a7b52",
  },
  {
    id: "everyday",
    name: "Everyday",
    kicker: "A Tuesday, photographed well",
    blurb:
      "No occasion required. Denim, a white tee and five minutes of honest light. The portrait you'll want in twenty years.",
    image: "/img/occasion-everyday.jpg",
    palette: ["#dcd3c4", "#a7b0aa", "#efe9df", "#4c4a45"],
    dress: "Denim, linen, a favourite tee",
    recommended: ["bone-paper", "sky", "window"],
    poses: [
      "Hands in your pockets, weight even.",
      "Look past me, then back to the lens.",
      "Soften your mouth — no smile yet.",
      "Now smile with your eyes only.",
    ],
    signature: "Relaxed, hands in pockets",
    accent: "#8b8a7e",
  },
  {
    id: "naming",
    name: "Naming",
    kicker: "Naming & dedication",
    blurb:
      "Aso-oke, gele, gold. We photograph the elders, the baby, and the joy in between — with the respect the day deserves.",
    image: "/img/occasion-family.jpg",
    palette: ["#7b2d3b", "#d8b47c", "#f2e6d4", "#2e1519"],
    dress: "Aso-oke, gele, lace or ceremonial white",
    recommended: ["terracotta", "crimson", "ivory-sweep"],
    poses: [
      "Baby in the crook of the arm, face towards me.",
      "Parents together, chins level, both looking down at the child.",
      "One frame with the gele at full height.",
      "Warm, proud, and still.",
    ],
    signature: "Baby cradled, parents level",
    accent: "#7b2d3b",
  },
  {
    id: "editorial",
    name: "Editorial",
    kicker: "Fashion & creative",
    blurb:
      "Hard light, deep shadow, a little attitude. The frame you'd send to a casting director.",
    image: "/img/studio-portrait.jpg",
    palette: ["#191512", "#b0502f", "#d8b47c", "#5c6a58"],
    dress: "Statement pieces, monochrome, texture",
    recommended: ["midnight", "emerald", "neon"],
    poses: [
      "Chin down, eyes up — look through the lens.",
      "Turn away, then snap back to me on my count.",
      "Let your hands be still. Only your eyes move.",
      "Give me nothing. Now give me everything.",
    ],
    signature: "Chin down, eyes cutting up",
    accent: "#8d2f2f",
  },
];

export type Step = { n: string; title: string; body: string };

export const sittingSteps: Step[] = [
  {
    n: "01",
    title: "Choose your format",
    body: "Pick the document — passport, visa, or a portrait sitting — and we load the exact millimetre grid for that authority.",
  },
  {
    n: "02",
    title: "Ada coaches the frame",
    body: "Our studio director speaks you into position: head straight, chin level, shoulders square, light even across the face.",
  },
  {
    n: "03",
    title: "The shutter has a checklist",
    body: "Face detection reads alignment, distance and expression live. The frame is only captured when the measurements pass.",
  },
  {
    n: "04",
    title: "Your files, in the right format",
    body: "Download a print-ready 300 dpi JPG, an upload-size file for the portal, and a 4 × 6 sheet with multiple copies.",
  },
];

export const testimonials = [
  {
    quote:
      "I did my Nigerian passport renewal at 11pm from my kitchen table. The voice kept telling me my chin was too high. It was. It was approved first try.",
    name: "Tolulope A.",
    detail: "Passport renewal · Lekki",
    initials: "TA",
  },
  {
    quote:
      "The wedding sample backdrops sold my fiancé on a studio session. We ended up doing the actual shoot here after seeing the guide.",
    name: "Chidera & Ifeanyi",
    detail: "Wedding portrait · Victoria Island",
    initials: "CI",
  },
  {
    quote:
      "I needed a corporate headshot by Monday. Twelve minutes, three takes, one really good frame. My whole team has now used it.",
    name: "Amina B.",
    detail: "Corporate headshot · Ikoyi",
    initials: "AB",
  },
];

export const faqs = [
  {
    q: "Can I really use a browser photo for an official document?",
    a: "Yes — if the lighting is even and the background is plain. Lumen guides you into the exact framing each authority requires, then exports at the correct pixel size and 300 dpi. For Nigerian passports the file also meets the NIS portal's 600 × 800 px, 2 MB upload rule.",
  },
  {
    q: "Does my camera feed leave my device?",
    a: "No. Everything — camera, face detection, background removal and scene classification — runs in your browser. Nothing is uploaded, stored on a server, or shared. Close the tab and the frames are gone.",
  },
  {
    q: "How does the occasion classifier work?",
    a: "After you capture, Lumen reads the palette, light quality, edge density and symmetry of your frame on-device, then matches it against the visual signature of eight occasion families. It tells you what the photograph reads as, with a confidence score.",
  },
  {
    q: "What if my photo fails the checklist?",
    a: "You'll see the failing item in plain language — head not centred, two faces detected, background too dark, glasses on. Fix it in the frame and retake. Nothing is lost.",
  },
  {
    q: "Can I print the passport photos here?",
    a: "You can export a 4 × 6 in print sheet with the correct number of copies at true millimetre scale, then take it to any photo lab. Our Lagos studio also prints in-studio by appointment.",
  },
  {
    q: "Who is Ada?",
    a: "Ada is Lumen's studio director — a speaking guide that reads your camera feed and talks you through posture, framing and expression. She speaks with the browser's own voice, so she works offline.",
  },
];

export const studio = {
  name: "Lumen",
  fullName: "Lumen Portrait Studio",
  city: "Lagos",
  address: "12B Adeola Odeku Street, Victoria Island, Lagos",
  phone: "+234 801 234 5678",
  email: "studio@lumenportrait.ng",
  hours: [
    { d: "Monday — Friday", h: "9:00 — 19:00" },
    { d: "Saturday", h: "10:00 — 18:00" },
    { d: "Sunday", h: "By appointment" },
  ],
  since: "Since 2016",
};

export const navLinks = [
  { href: "/", label: "The Studio" },
  { href: "/passport", label: "Passport Space" },
  { href: "/photoshoot", label: "Photo Shoot" },
  { href: "/gallery", label: "Occasions" },
  { href: "/studio", label: "Visit" },
  { href: "/archive", label: "Archive" },
];
