import Link from "next/link";
import Image from "next/image";
import { GridFour, Lock, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import RevealObserver from "@/components/reveal-observer";
import AdaDemo from "@/components/ada-demo";
import Faq from "@/components/faq";
import { Eyebrow, Reveal, Section } from "@/components/ui";
import { occasions, sittingSteps, studio, testimonials, passportSpecs } from "@/lib/studio";
import { backdrops } from "@/lib/backdrops";
import { backdropCss } from "@/lib/paint";

export default function Home() {
  return (
    <>
      <RevealObserver />

      {/* ————————————————————— HERO ————————————————————— */}
      <section className="relative min-h-[92svh] overflow-hidden bg-ink">
        <div className="absolute inset-0">
          <Image
            src="/img/studio-hero.jpg"
            alt="The Lumen studio floor: seamless ivory paper, a large softbox and window light"
            fill
            priority
            sizes="100vw"
            className="animate-slow-zoom object-cover object-[62%_center]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink/92 via-ink/70 to-ink/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-ink/30" />
          <div className="grain absolute inset-0" />
        </div>

        <div className="container-x relative flex min-h-[92svh] flex-col justify-end pb-14 pt-32 md:justify-center md:pb-24">
          <div className="max-w-[46rem]">
            <p className="eyebrow flex items-center gap-3 text-brass-light">
              <span className="inline-block h-px w-8 bg-brass-light/60" aria-hidden="true" />
              {studio.city} · {studio.since}
            </p>

            <h1 className="display-xl mt-5 text-bone">
              <span className="block animate-fade-up opacity-0" style={{ animationDelay: "120ms" }}>
                A portrait studio
              </span>
              <span className="block animate-fade-up opacity-0" style={{ animationDelay: "250ms" }}>
                that fits in
              </span>
              <span className="block animate-fade-up opacity-0" style={{ animationDelay: "380ms" }}>
                your <span className="italic text-brass-light">browser</span>.
              </span>
            </h1>

            <p className="mt-7 max-w-[34rem] animate-fade-up text-[1.0625rem] leading-relaxed text-bone/70 opacity-0" style={{ animationDelay: "520ms" }}>
              Passport photographs with a director who speaks your posture into place.
              Portrait sittings on twenty painted backdrops, classified the moment you capture.
              No queue, no upload, no waiting for the lab.
            </p>

            <div className="mt-9 flex animate-fade-up flex-col gap-3 opacity-0 sm:flex-row sm:items-center" style={{ animationDelay: "640ms" }}>
              <Link
                href="/passport"
                className="focus-ring group inline-flex items-center justify-center gap-2.5 rounded-full bg-bone px-6 py-3.5 text-[0.875rem] font-semibold text-ink transition-all hover:bg-paper hover:shadow-lift"
              >
                Take a passport photo
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="transition-transform duration-300 group-hover:translate-x-0.5">
                  <path d="M2 7h9M7.5 3 11.5 7l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <Link
                href="/photoshoot"
                className="focus-ring group inline-flex items-center justify-center gap-2.5 rounded-full border border-bone/25 px-6 py-3.5 text-[0.875rem] font-semibold text-bone transition-colors hover:border-bone/50 hover:bg-bone/5"
              >
                Step into the photo shoot
              </Link>
            </div>

            <div className="mt-10 grid max-w-[34rem] animate-fade-up grid-cols-3 gap-4 border-t border-bone/10 pt-5 opacity-0" style={{ animationDelay: "760ms" }}>
              {[
                { k: String(backdrops.filter((b) => b.group === "shoot").length), l: "painted sets" },
                { k: String(passportSpecs.length), l: "document formats" },
                { k: "0", l: "files uploaded" },
              ].map((s) => (
                <div key={s.l}>
                  <p className="font-display text-[1.6rem] leading-none text-bone">{s.k}</p>
                  <p className="mt-1 text-[0.625rem] uppercase tracking-[0.16em] text-bone/62">{s.l}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 max-w-[26rem] animate-fade-up opacity-0 md:absolute md:bottom-10 md:right-8 md:mt-0 lg:right-10" style={{ animationDelay: "900ms" }}>
            <AdaDemo />
          </div>
        </div>
      </section>

      {/* ————————————————————— MARQUEE / SPEC STRIP ————————————————————— */}
      <div className="border-y border-line bg-bone-deep/60">
        <div className="container-x flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4">
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-ink-mute">
            Formats loaded
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {passportSpecs.map((s) => (
              <span key={s.id} className="inline-flex items-baseline gap-1.5 text-[0.75rem] text-ink">
                <span aria-hidden="true">{s.flag}</span>
                <span className="font-medium">{s.country}</span>
                <span className="text-[0.625rem] tabular-nums text-ink-mute">{s.widthMM}×{s.heightMM}</span>
              </span>
            ))}
          </div>
          <Link href="/passport" className="text-[0.6875rem] font-semibold text-brass-deep underline decoration-brass/40 underline-offset-4 hover:decoration-brass">
            All specifications
          </Link>
        </div>
      </div>

      {/* ————————————————————— TWO SPACES ————————————————————— */}
      <Section className="pb-8 md:pb-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-[36rem]">
            <Eyebrow>Two studios, one address</Eyebrow>
            <h2 className="display-lg mt-4">
              The passport space and the <span className="italic">photo shoot</span>.
            </h2>
          </div>
          <p className="max-w-[24rem] text-[0.875rem] leading-relaxed text-ink-mute">
            They share a lighting philosophy and a checklist. What changes is the brief:
            one is measured to the millimetre, the other is played by ear.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {[
            {
              href: "/passport",
              img: "/img/studio-passport.jpg",
              kicker: "Studio 01",
              title: "Passport space",
              body: "A speaking director, a live compliance grid, and clean backdrop replacement. For passports, visas and anything biometric.",
              points: ["Head height & eye line verified live", "White, grey and cream backdrops", "Print sheet + portal-ready files"],
              accent: "text-sage",
            },
            {
              href: "/photoshoot",
              img: "/img/studio-portrait.jpg",
              kicker: "Studio 02",
              title: "Photo shoot space",
              body: "Twenty painted sets, from ivory sweeps to emerald velvet. Choose the occasion, or let the studio classify the frame.",
              points: ["Stills and short moving portraits", "Occasion classifier with signals", "Studio card & caption export"],
              accent: "text-brass-deep",
            },
          ].map((card, i) => (
            <Reveal key={card.href} delay={i * 90}>
              <Link
                href={card.href}
                className="focus-ring group relative block overflow-hidden rounded-[22px] border border-line bg-paper shadow-soft transition-all duration-500 hover:shadow-lift"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  <Image
                    src={card.img}
                    alt=""
                    fill
                    sizes="(min-width: 768px) 46vw, 92vw"
                    className="object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-[1.045]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/55 via-transparent to-transparent" />
                  <span className="absolute left-4 top-4 rounded-full bg-bone/90 px-2.5 py-1 text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink backdrop-blur">
                    {card.kicker}
                  </span>
                  <span className={`absolute bottom-4 left-4 font-display text-[1.6rem] leading-none text-bone`}>
                    {card.title}
                  </span>
                </div>
                <div className="p-5">
                  <p className="text-[0.875rem] leading-relaxed text-ink-mute">{card.body}</p>
                  <ul className="mt-4 space-y-1.5">
                    {card.points.map((p) => (
                      <li key={p} className="flex items-start gap-2 text-[0.8125rem] text-ink">
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className={`mt-1 shrink-0 ${card.accent}`} aria-hidden="true">
                          <path d="m2 6.2 2.4 2.3L10 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        {p}
                      </li>
                    ))}
                  </ul>
                  <span className="mt-5 inline-flex items-center gap-2 text-[0.75rem] font-semibold text-ink">
                    Enter {card.title.toLowerCase()}
                    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" className="transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true">
                      <path d="M2 7h9M7.5 3 11.5 7l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ————————————————————— HOW IT WORKS ————————————————————— */}
      <Section className="border-t border-line">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <Eyebrow>The sitting</Eyebrow>
            <h2 className="display-lg mt-4">
              Four steps from <span className="italic">standing awkwardly</span> to a frame that reads.
            </h2>
            <p className="mt-5 max-w-[28rem] text-[0.9375rem] leading-relaxed text-ink-mute">
              The studio does the measuring. You do the standing. Ada keeps the conversation going,
              and the shutter waits until the frame is right.
            </p>
            <div className="mt-8 overflow-hidden rounded-2xl border border-line">
              <Image
                src="/img/studio-passport.jpg"
                alt="A white seamless backdrop lit by two softboxes in the Lumen passport corner"
                width={1400}
                height={700}
                sizes="(min-width: 1024px) 40vw, 92vw"
                className="h-auto w-full object-cover"
              />
            </div>
          </div>

          <ol className="divide-y divide-line border-y border-line">
            {sittingSteps.map((s, i) => (
              <Reveal as="li" key={s.n} delay={i * 70} className="group flex gap-5 py-6 md:py-7">
                <span className="font-display text-[1.35rem] leading-none text-brass/70 transition-colors group-hover:text-brass">
                  {s.n}
                </span>
                <div>
                  <h3 className="text-[1.0625rem] font-medium tracking-[-0.01em]">{s.title}</h3>
                  <p className="mt-1.5 max-w-[30rem] text-[0.875rem] leading-relaxed text-ink-mute">{s.body}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </Section>

      {/* ————————————————————— OCCASIONS ————————————————————— */}
      <section className="relative overflow-hidden border-y border-line bg-ink py-16 text-bone md:py-24">
        <div className="grain pointer-events-none absolute inset-0 opacity-40" />
        <div className="container-x relative">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-[34rem]">
              <Eyebrow className="text-brass-light">The occasion classifier</Eyebrow>
              <h2 className="display-lg mt-4 text-bone">
                Every frame has an <span className="italic text-brass-light">occasion</span>. The studio names it.
              </h2>
            </div>
            <p className="max-w-[26rem] text-[0.875rem] leading-relaxed text-bone/70">
              On capture, Lumen reads palette temperature, contrast, symmetry, texture and the backdrop itself —
              then tells you which of eight occasion families your photograph belongs to, with the reasoning.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {occasions.map((o, i) => (
              <Reveal key={o.id} delay={i * 45}>
                <Link href="/gallery" className="focus-ring group block overflow-hidden rounded-xl border border-bone/12">
                  <div className="relative aspect-[3/4] overflow-hidden">
                    <Image
                      src={o.image}
                      alt={`${o.name} portrait sample`}
                      fill
                      sizes="(min-width: 1024px) 12vw, 45vw"
                      className="object-cover opacity-85 transition-all duration-700 group-hover:scale-105 group-hover:opacity-100"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/10 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-2.5">
                      <p className="text-[0.6875rem] font-semibold leading-tight">{o.name}</p>
                      <p className="mt-0.5 line-clamp-1 text-[0.5rem] uppercase tracking-[0.1em] text-bone/62">{o.kicker}</p>
                    </div>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-bone/10 pt-6">
            <p className="max-w-[38rem] text-[0.75rem] leading-relaxed text-bone/62">
              The classifier runs on your device in the same pass as the colour grade — no cloud call, no model download
              beyond the two we ship with the studio.
            </p>
            <Link href="/photoshoot" className="focus-ring group inline-flex items-center gap-2 rounded-full border border-bone/25 px-4 py-2.5 text-[0.75rem] font-semibold text-bone transition-colors hover:border-bone/50 hover:bg-bone/5">
              Try the classifier
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className="transition-transform group-hover:translate-x-1" aria-hidden="true">
                <path d="M2 7h9M7.5 3 11.5 7l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          </div>
        </div>
      </section>

      {/* ————————————————————— BACKDROP LIBRARY ————————————————————— */}
      <Section className="border-t border-line">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-[34rem]">
            <Eyebrow>The set shelf</Eyebrow>
            <h2 className="display-lg mt-4">
              Twenty backdrops, <span className="italic">painted live</span>.
            </h2>
            <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-mute">
              Every set is generated in your browser — seamless paper sweeps, fluted plaster,
              candlelit falloff, confetti. Swap one for another and your background changes in the same frame.
            </p>
          </div>
          <Link href="/photoshoot" className="focus-ring group inline-flex items-center gap-2 rounded-full border border-line px-4 py-2.5 text-[0.75rem] font-semibold text-ink transition-colors hover:border-brass hover:text-brass-deep">
            Try them all
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className="transition-transform group-hover:translate-x-1" aria-hidden="true">
              <path d="M2 7h9M7.5 3 11.5 7l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>

        <div className="mt-9 grid gap-5 lg:grid-cols-[0.78fr_1.22fr]">
          <Reveal className="relative overflow-hidden rounded-2xl border border-line">
            <Image
              src="/img/set-ivory.jpg"
              alt="A warm ivory seamless paper sweep in the studio"
              width={860}
              height={1200}
              sizes="(min-width: 1024px) 34vw, 92vw"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent p-4">
              <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-bone/70">Set 01</p>
              <p className="mt-0.5 font-display text-[1.15rem] leading-none text-bone">Ivory Sweep</p>
            </div>
          </Reveal>

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
          {backdrops.filter((b) => b.group === "shoot").map((b, i) => (
            <Reveal key={b.id} delay={i * 30}>
              <div className="group cursor-default" title={b.note}>
                <div
                  className="relative aspect-[3/4] overflow-hidden rounded-lg border border-line transition-transform duration-500 group-hover:-translate-y-1 group-hover:shadow-soft"
                  style={{ background: backdropCss(b) }}
                >
                  <span className="absolute inset-0 bg-gradient-to-t from-black/12 to-transparent" aria-hidden="true" />
                  <span className="absolute inset-0 ring-1 ring-inset ring-white/20" aria-hidden="true" />
                </div>
                <p className="mt-1.5 truncate text-[0.625rem] font-medium text-ink-soft">{b.name}</p>
              </div>
            </Reveal>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-4 rounded-2xl border border-line bg-paper/60 p-5 sm:grid-cols-3">
          {[
            { t: "Passport-safe solids", d: "Pure white, studio grey and warm ivory keyed to the exact authority you're applying to." },
            { t: "Painted studio sets", d: "Paper sweeps, fluted plaster, velvet and neon — each recipe deterministic, so your captured frame matches the preview." },
            { t: "Real separation", d: "A segmentation model cuts you out of the actual room and seats you on the set, edges softened for a natural cut." },
          ].map((c) => (
            <div key={c.t}>
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-brass-deep">{c.t}</p>
              <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-mute">{c.d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* ————————————————————— MOVING PORTRAITS ————————————————————— */}
      <Section className="border-t border-line">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <Eyebrow>Moving portraits</Eyebrow>
            <h2 className="display-lg mt-4">
              A portrait that <span className="italic">moves</span>.
            </h2>
            <p className="mt-4 max-w-[27rem] text-[0.9375rem] leading-relaxed text-ink-mute">
              A still catches one breath. A moving portrait catches the turn, the laugh,
              the second before you settle. Six directed takes, filmed straight off the
              studio stage — backdrop, cut-out and grade already baked in.
            </p>
            <p className="mt-3 max-w-[27rem] text-[0.875rem] leading-relaxed text-ink-mute">
              Recorded with your browser's own encoder, on your device. Nothing is uploaded,
              nothing is re-encoded on a server, and the clip is yours to keep.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                href="/photoshoot"
                className="focus-ring inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-[0.8125rem] font-semibold text-bone transition-colors hover:bg-ink-soft"
              >
                Film a moving portrait
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M3 7h8M7.5 3.5 11 7l-3.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-2.5 text-[0.6875rem] font-medium text-ink-mute">
                <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
                WebM / MP4 · 1080 px
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {[
              { n: "The Breath", s: "5s", d: "Stillness, one slow blink." },
              { n: "The Turn", s: "6s", d: "A quarter turn and back." },
              { n: "The Arrival", s: "5s", d: "Neutral into a real smile." },
              { n: "The Entrance", s: "8s", d: "Two steps, easy arms." },
              { n: "The Laugh", s: "6s", d: "Caught mid-motion." },
              { n: "The Veil", s: "7s", d: "Fabric lifted and released." },
            ].map((c, i) => (
              <Reveal key={c.n} delay={i * 55}>
                <div className="h-full rounded-xl border border-line bg-paper p-3.5 transition-colors hover:border-brass/50">
                  <div className="flex items-baseline justify-between gap-1">
                    <p className="font-display text-[0.9375rem] leading-tight">{c.n}</p>
                    <span className="shrink-0 text-[0.5625rem] font-semibold tabular-nums text-brass-deep">{c.s}</span>
                  </div>
                  <p className="mt-1.5 text-[0.6875rem] leading-relaxed text-ink-mute">{c.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </Section>

      {/* ————————————————————— SPECIFICATIONS ————————————————————— */}
      <Section className="border-t border-line">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <Eyebrow>Checked, not guessed</Eyebrow>
            <h2 className="display-lg mt-4">
              The measurements an officer <span className="italic">actually</span> reads.
            </h2>
            <p className="mt-4 max-w-[27rem] text-[0.9375rem] leading-relaxed text-ink-mute">
              Every format in the studio carries its head-height band, eye line, background rule and
              eyewear policy. Ada and the shutter both work from that same sheet of numbers.
            </p>
            <div className="mt-6 rounded-2xl border border-line bg-paper p-4">
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">What gets checked, live</p>
              <ul className="mt-3 space-y-2">
                {[
                  ["Head height on the grid", "50–69% for Nigeria"],
                  ["Eye line on the guide", "≈60% from the bottom"],
                  ["Head centred", "horizontal offset < 4.5%"],
                  ["Even light on the face", "luminance spread < 0.12"],
                  ["Background compliance", "neutrality > 0.90"],
                  ["One face in frame", "no other people"],
                ].map(([k, v], i) => (
                  <li key={k} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 text-[0.75rem] last:border-0 last:pb-0">
                    <span className="flex items-center gap-2 text-ink">
                      <span className="grid h-4 w-4 place-items-center rounded-full bg-sage/12 text-sage">
                        <svg width="8" height="8" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m2.5 6.2 2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </span>
                      {k}
                    </span>
                    <span className="text-right text-[0.6875rem] text-ink-mute">{v}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-line bg-paper">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-mute">Format chart</p>
              <p className="text-[0.625rem] text-ink-mute">ICAO 9303 &amp; published authority guidance</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-[0.75rem]">
                <thead>
                  <tr className="border-b border-line text-[0.5625rem] uppercase tracking-[0.14em] text-ink-mute">
                    <th className="px-4 py-2.5 font-semibold">Authority</th>
                    <th className="px-3 py-2.5 font-semibold">Print</th>
                    <th className="px-3 py-2.5 font-semibold">Head</th>
                    <th className="px-3 py-2.5 font-semibold">Background</th>
                    <th className="px-3 py-2.5 font-semibold">Glasses</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Upload</th>
                  </tr>
                </thead>
                <tbody>
                  {passportSpecs.map((s) => (
                    <tr key={s.id} className="border-b border-line/60 last:border-0">
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span className="mr-1.5" aria-hidden="true">{s.flag}</span>
                        <span className="font-medium">{s.country}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-ink-mute">{s.widthMM}×{s.heightMM}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-ink-mute">{Math.round(s.headMin * 100)}–{Math.round(s.headMax * 100)}%</td>
                      <td className="px-3 py-2.5 text-ink-mute">{s.backgroundLabel}</td>
                      <td className="px-3 py-2.5 text-ink-mute">{s.glasses === "not allowed" ? "No" : "Yes"}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink-mute">{s.pxW}×{s.pxH}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-line px-4 py-3">
              <Link href="/passport" className="text-[0.75rem] font-semibold text-brass-deep underline decoration-brass/40 underline-offset-4 hover:decoration-brass">
                Load any format into the passport space →
              </Link>
            </div>
          </div>
        </div>
      </Section>

      {/* ————————————————————— PRIVACY / CRAFT ————————————————————— */}
      <Section>
        <div className="grid gap-10 md:grid-cols-3">
          {[
            { icon: Lock, t: "Nothing leaves the room", d: "Face tracking, background segmentation and classification all run in your browser. There is no server to send a frame to." },
            { icon: GridFour, t: "Measured, not guessed", d: "Head height, eye line and centring are checked against the actual specification of the authority you're applying to." },
            { icon: DownloadSimple, t: "Files that labs accept", d: "Exports carry 300 or 600 dpi metadata, true millimetre dimensions and a 4×6 print sheet with cut marks." },
          ].map((f, i) => (
            <Reveal key={f.t} delay={i * 80}>
              <f.icon size={26} weight="light" className="text-brass" />
              <h3 className="mt-4 text-[1.0625rem] font-medium">{f.t}</h3>
              <p className="mt-2 text-[0.875rem] leading-relaxed text-ink-mute">{f.d}</p>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ————————————————————— TESTIMONIALS ————————————————————— */}
      <Section className="border-t border-line">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Eyebrow>From the guest book</Eyebrow>
            <h2 className="display-lg mt-4">People who stopped queuing.</h2>
          </div>
          <div className="flex items-center gap-2 text-[0.75rem] text-ink-mute">
            <span className="flex gap-0.5 text-brass" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <svg key={i} width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.6l1.9 4 4.4.6-3.2 3.1.8 4.3L8 11.6 4.1 13.6l.8-4.3L1.7 6.2 6.1 5.6 8 1.6Z" /></svg>
              ))}
            </span>
            4.9 average · 1,240 sittings
          </div>
        </div>

        <div className="mt-9 grid gap-4 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <Reveal key={t.name} delay={i * 80}>
              <figure className="flex h-full flex-col justify-between rounded-2xl border border-line bg-paper p-5 shadow-soft">
                <blockquote className="text-[0.9375rem] leading-relaxed text-ink-soft">
                  <span className="font-display text-[1.6rem] leading-none text-brass/50" aria-hidden="true">“</span>
                  {t.quote}
                </blockquote>
                <figcaption className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-bone-deep text-[0.625rem] font-semibold tracking-[0.04em] text-ink">
                    {t.initials}
                  </span>
                  <span>
                    <span className="block text-[0.8125rem] font-medium leading-tight">{t.name}</span>
                    <span className="block text-[0.6875rem] text-ink-mute">{t.detail}</span>
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ————————————————————— FAQ + VISIT ————————————————————— */}
      <Section className="border-t border-line">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <Eyebrow>Studio notes</Eyebrow>
            <h2 className="display-lg mt-4">Questions before you sit.</h2>
            <p className="mt-4 max-w-sm text-[0.875rem] leading-relaxed text-ink-mute">
              Still unsure? Call the studio between 9 and 19, Monday to Friday. A human answers.
            </p>
            <div className="mt-6 rounded-2xl border border-line bg-paper p-4">
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Visit the room</p>
              <p className="mt-2 text-[0.875rem] leading-relaxed">{studio.address}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={`tel:${studio.phone.replace(/\s/g, "")}`} className="focus-ring inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-2 text-[0.75rem] font-semibold text-bone">
                  Call the studio
                </a>
                <Link href="/studio" className="focus-ring inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[0.75rem] font-medium text-ink hover:border-brass">
                  Directions &amp; hours
                </Link>
              </div>
            </div>
          </div>
          <Faq />
        </div>
      </Section>

      {/* ————————————————————— CTA ————————————————————— */}
      <section className="relative overflow-hidden bg-ink">
        <Image
          src="/img/studio-portrait.jpg"
          alt=""
          fill
          sizes="100vw"
          className="object-cover object-center opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/40" />
        <div className="container-x relative py-20 md:py-28">
          <Reveal className="max-w-[38rem]">
            <p className="eyebrow text-brass-light">The next sitting</p>
            <h2 className="display-lg mt-4 text-bone">
              The light is already <span className="italic text-brass-light">right</span>. Come stand in it.
            </h2>
            <p className="mt-4 text-[0.9375rem] leading-relaxed text-bone/70">
              Two minutes to a passport photo. A little longer for a portrait worth printing.
              Both start with the same short step into the studio.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/passport" className="focus-ring inline-flex items-center justify-center gap-2 rounded-full bg-bone px-6 py-3.5 text-[0.875rem] font-semibold text-ink transition-colors hover:bg-paper">
                Open the passport space
              </Link>
              <Link href="/photoshoot" className="focus-ring inline-flex items-center justify-center gap-2 rounded-full border border-bone/25 px-6 py-3.5 text-[0.875rem] font-semibold text-bone transition-colors hover:border-bone/50 hover:bg-bone/5">
                Open the photo shoot
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
