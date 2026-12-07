# Lumen Portrait Studio

A working photography studio you can enter from a browser. Two rooms share one
address:

- **Passport space** — ICAO-compliant passport and visa photographs, with a
  speaking director (Ada) who talks you into the correct posture and a live
  checklist that verifies head height, eye line, centring, light and background
  compliance against the specification of the authority you're applying to.
- **Photo shoot space** — portraits on twenty studio backdrops (seamless paper
  sweeps, fluted plaster, candlelit velvet, confetti sets) with an on-device
  occasion classifier that names the frame on capture — wedding, birthday,
  corporate, milestone, family, naming, everyday or editorial.

Camera capture, face detection, background segmentation and scene
classification all run **on the device**. No image is ever uploaded.

## Stack

| | |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack) |
| UI | React 19, TypeScript (strict) |
| Styling | Tailwind CSS v4 (`@theme`, custom utilities) |
| Type | Fraunces (display) + Manrope (text), self-hosted via `@fontsource-variable` |
| Vision | MediaPipe FaceDetection + SelfieSegmentation, self-hosted under `public/vendor` |
| Voice | Web Speech API (`SpeechSynthesis`) with a caption fallback |
| Storage | IndexedDB for the local capture archive, `localStorage` for preferences |

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # static-prerenderable production build
npm start
```

Camera access requires a secure context. `localhost` counts; a LAN IP does not
unless served over HTTPS or with the browser flag relaxed.

## Routes

| Route | What it is |
|---|---|
| `/` | The studio: hero, the two rooms, how a sitting works, occasion library, set shelf, specification chart, privacy, testimonials, FAQ |
| `/passport` | The live passport space — spec picker, camera stage, Ada, checklist, exports |
| `/photoshoot` | The live photo-shoot space — set shelf, aspect ratios, Ada, live read, classifier result |
| `/gallery` | The occasion library: palette, wardrobe, recommended sets and a pose card per occasion |
| `/studio` | The physical room: address, hours, schematic map, rate card, appointment form |
| `/archive` | Frames captured in this browser (IndexedDB) — re-download or clear |

## How the studio works

### Framing solve — `src/lib/composite.ts`
`computeGeometry()` turns a detected face box into a crop that fills the target
format while placing the head at the requested fraction and the eyes on the
guide. FaceDetection's box spans forehead→chin, so the physical crown is
modelled 0.35 box-heights above the box top and the eyes 0.40 below it. The
crop is clamped to the largest rectangle of the target aspect that fits in the
video and to a minimum height so exports don't turn to mush.

### Compliance — `src/lib/checklist.ts`
Each check is a measurement, not a vibe: head height as a fraction of the
frame, eye line from the bottom, horizontal offset, luminance spread across the
face, exposure, backdrop neutrality and face count. Failures carry the spoken
instruction Ada uses to correct them. The shutter stays locked until the
weighted-mandatory checks pass.

### Classification — `src/lib/classify.ts`
Eight occasion families, each with a signature measured from real studio
frames: warmth, vibrancy, contrast, symmetry, texture, hue-count, backdrop
neutrality and people-in-frame. A frame is scored against every signature by
weighted similarity; the top match is reported with the signals that decided it
and the runner-up. Confidence is deliberately capped — a heuristic classifier
should never claim certainty.

Validated against six studio samples: 6/6 correct, and it generalises sensibly
to synthetic frames (cool/dark → Editorial, warm/gold → Birthday, three people
→ Family).

### Backdrops — `src/lib/paint.ts`
Each set is painted procedurally onto a canvas. Recipes are deterministic in
composition so a captured frame matches the previewed one. Linear gradients are
used in preference to radial ones, and column boundaries in the fluted set are
snapped to whole pixels — at 1600 px the largest single-pixel step is 2/255.

### Exports — `src/lib/print.ts`, `src/lib/exif.ts`
- Portal file (600 px wide), print quality at the spec's native pixel size, a
  600 dpi master, and a true-millimetre 4 × 6 print sheet with cut marks.
- JPEGs carry a **JFIF APP0** segment with the correct DPI (replacing any
  existing APP0 rather than stacking a second one) and an **APP1/EXIF** block
  with Artist, ImageDescription and Software. The full segment chain is
  `APP0 → APP1 → APP2(ICC) → tables`, verified byte-by-byte.

### The director — `src/lib/voice.ts`, `src/components/ada-coach.tsx`
Ada picks the best available English voice (preferring "natural"/"neural"),
remembers the visitor's choice and pace, exposes every line as a caption, and
lets the visitor interject with "Check my frame" at any point. Speech is
best-effort: if the browser has no engine, the script still reads as a
director's note.

## Passport specifications

Head-height ranges, eye lines, backgrounds and eyewear policies follow ICAO
9303 and the published guidance of the issuing authorities (NIS, US State,
HM Passport Office, IRCC, Schengen, China MFA, India MEA). **Always confirm
with the issuing office before submitting** — requirements change, and the
studio's spec table is data, not authority.

## Accessibility & performance

- Semantic landmarks, a skip link, visible focus rings on every control.
- Live regions for Ada's captions and the checklist summary.
- `prefers-reduced-motion` disables reveals, zooms and sliders' transitions.
- Models are lazy-loaded on first use of a studio room, not on the landing page.
- If a model can't load, the studios degrade: framing falls back to a centre
  solve and backdrop replacement falls back to a local chroma key.

## Project layout

```
src/
  app/          routes, metadata, sitemap, robots, icon
  components/   stage, Ada, checklist, studios, archive, booking, chrome
  lib/          vision, composite, paint, classify, checklist, print, exif,
                voice, cues, social, studio content
public/
  img/          studio and occasion photography, set plate
  vendor/       self-hosted MediaPipe face + segmentation models
```

## Notes

The physical studio details (`src/lib/studio.ts`) — address, phone, email,
hours — are placeholders. Replace them before publishing.
