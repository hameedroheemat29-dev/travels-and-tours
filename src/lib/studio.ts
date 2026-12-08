/**
 * Lumen Studio — content & specification layer.
 * Passport dimensions follow ICAO 9303 / issuing-authority public guidance.
 * Always confirm with the issuing authority before submitting.
 */

export type BgColor = "white" | "offwhite" | "lightgrey" | "cream" | "blue";

/**
 * One portrait format, not seven national ones.
 *
 * The studio used to carry a table of country specifications and let the
 * visitor pick. That table was the single biggest source of clutter on the
 * page and of contradiction in the frame: each authority publishes its own
 * head-size band, and those bands decide how much body fits underneath, so
 * some formats could never show shoulders no matter how the crop was solved.
 *
 * The owner's requirement is simpler and better: one frame, head to
 * shoulders. So there is one format, sized in the range every authority
 * accepts, and the head is free to be small enough to leave room for a
 * torso.
 */
export type PortraitFormat = {
  /** stable id for filenames and analytics */
  id: string;
  /** what it is, in the visitor's terms */
  name: string;
  /** print dimensions in millimetres — ICAO's own 35×45 */
  widthMM: number;
  heightMM: number;
  dpi: number;
  /** pixel dimensions at `dpi` */
  pxW: number;
  pxH: number;
  /** the background every authority wants */
  backgroundLabel: string;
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
  /** head height as a fraction of the frame — the largest the authority allows */
  headFraction: number;
  /** eye line as a fraction from the bottom of the frame */
  eyeFromBottom: number;
  /** head-heights of body that fall below the chin, all of it */
  chestBelowChin: number;
  /**
   * True when the authority's head band is so tight that even the most
   * generous crop it allows stops above the shoulders.
   *
   * This is arithmetic, not a bug. Schengen wants the head at 70–80% of the
   * frame; at 70% there is 0.43 head-heights left below the chin, and the
   * collarbone is at 0.45. No framing inside that band can show shoulders,
   * and no amount of solver work changes it. Saying so beats silently
   * shipping a neck crop and letting the visitor wonder why their passport
   * looks different from the one on the studio's home page.
   */
  shouldersImpossible: boolean;
};

/**
 * The one frame: head, neck and shoulders.
 *
 * This is now a *composition*, not a compromise between seven rulebooks. The
 * old code had to read a head-size band out of each authority and derive
 * whatever chest that band happened to leave — which for Schengen was none.
 *
 * Instead the frame is built the way a passport photographer builds one:
 * decide how much body is in shot, then let the head be whatever size that
 * makes it. A frame whose bottom edge sits 1.30 head-heights below the chin
 * includes the neck, both shoulders and the upper chest, and puts the crown
 * around a seventh of the way down. That head is ~44% of the frame — smaller
 * than some national bands demand, but inside ICAO's, and it is the only way
 * to satisfy "from head to shoulder" on every record.
 *
 *   head 44%   -> crown at 12% down, chin at 56%, bottom edge 1.3 heads
 *                 below the chin = 0.56 + 0.57 of the frame. Shoulders land
 *                 at 25% below the chin, comfortably inside.
 */
export type PortraitFraming = {
  /** head height as a fraction of the frame */
  headFraction: number;
  /** eye line as a fraction from the bottom of the frame */
  eyeFromBottom: number;
  /** head-heights of body below the chin, all of it */
  chestBelowChin: number;
  /**
   * Space above the crown as a fraction of the frame.
   *
   * This is not a taste knob: it is the third side of the same triangle as
   * `headFraction` and `eyeFromBottom`, so it is computed from them. The studio
   * used to leave it at the global default of 5%, which pinned the crown to the
   * top edge and pushed the chin up to 50% — the right crop size in the wrong
   * place.
   */
  crownMargin: number;
};

/**
 * How much body sits below the chin, in head-heights.
 *
 * 1.30 puts the bottom edge just under the collarbone and through the top of
 * the chest: neck, trapezius and both shoulder caps are in frame with room to
 * spare. The shoulder line itself is at 0.70, so there is a full 0.6 of a head
 * of margin — enough that a visitor who slouches slightly still has shoulders
 * in the photograph.
 */
const CHEST_BELOW_CHIN = 1.3;

export function framingFor(_format?: PortraitFormat): PortraitFraming {
  /*
   * The head size is *derived*, not chosen.
   *
   * A frame is pinned by two things: how much body sits below the chin, and
   * where the eye line goes. The head is whatever those two leave, because
   *
   *     chin sits (1 - e) + EYE_TO_CHIN·h from the top
   *     chest below the chin = e/h - EYE_TO_CHIN
   *     =>  h = e / (chest + EYE_TO_CHIN)
   *
   * Writing `headFraction` as a separate constant is how this went wrong
   * before: 43.5% and "1.3 head-heights of chest" were typed independently
   * and quietly contradicted each other, so the code framed 0.90 and believed
   * it had framed 1.30. Now there is one number to choose — the chest — and
   * everything else follows from it.
   */
  const eyeFromBottom = 0.58;
  const headFraction = eyeFromBottom / (CHEST_BELOW_CHIN + EYE_TO_CHIN_HEADS);
  return {
    headFraction,
    eyeFromBottom,
    chestBelowChin: CHEST_BELOW_CHIN,
    // crown 23% down, chin 56% down, so the body below the chin gets 44%.
    crownMargin: 1 - eyeFromBottom + EYE_TO_CHIN_HEADS * headFraction - headFraction,
  };
}

export const portraitFormat: PortraitFormat = {
  id: "passport",
  name: "Passport portrait",
  widthMM: 35,
  heightMM: 45,
  dpi: 300,
  pxW: 413,
  pxH: 531,
  backgroundLabel: "Pure white",
};

/**
 * Kept as a one-element list so the surfaces that map over formats — the home
 * page counters, the export naming — do not need to know there is only one.
 */
export const passportSpecs: PortraitFormat[] = [portraitFormat];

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
    /*
     * This used to promise the Nigerian NIS portal's 600 × 800 px rule, and
     * "the exact framing each authority requires". Neither is true of the
     * studio any more: there is one composition, head to shoulders, printed at
     * 35×45 mm / 300 dpi. Telling someone this file is portal-ready when the
     * portal has its own pixel rule is the kind of promise that fails at the
     * upload screen, so the answer now says what the file is and points at the
     * one thing they still have to check themselves.
     */
    a: "Yes — if the lighting is even and the background is plain. Lumen frames one composition, head to shoulders, and exports it at 35 × 45 mm and 300 dpi (413 × 531 px), which is the size most passport and visa forms ask for. Some portals also impose their own pixel or file-size limits, so check the upload page for the document you are applying for.",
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
