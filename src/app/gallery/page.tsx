import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { occasions, studio } from "@/lib/studio";
import { Eyebrow, Reveal, Section } from "@/components/ui";
import RevealObserver from "@/components/reveal-observer";

export const metadata: Metadata = {
  title: "Occasions — what the studio shoots and how it reads",
  description:
    "Wedding, birthday, corporate, milestone, family, naming, everyday and editorial. See the visual signature, the wardrobe, the pose card and the backdrops for each occasion family.",
};

export default function GalleryPage() {
  return (
    <>
      <RevealObserver />
      <section className="relative overflow-hidden border-b border-line bg-bone-deep/50 pb-12 pt-28 md:pb-16 md:pt-36">
        <div className="container-x">
          <Eyebrow>The occasion library</Eyebrow>
          <h1 className="display-xl mt-4 max-w-[46rem] text-[clamp(2.4rem,6vw,4.5rem)]">
            Eight occasions, <span className="italic">each with its own light</span>.
          </h1>
          <p className="mt-5 max-w-[36rem] text-[0.9375rem] leading-relaxed text-ink-mute">
            This is the reference the classifier compares your frame against. Every occasion has a
            signature palette, a light shape, a wardrobe note and a pose card you can take into the shoot.
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            {occasions.map((o) => (
              <a
                key={o.id}
                href={`#${o.id}`}
                className="focus-ring rounded-full border border-line bg-paper px-3 py-1.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-brass hover:text-brass-deep"
              >
                {o.name}
              </a>
            ))}
          </div>
        </div>
      </section>

      <Section className="space-y-16 md:space-y-24">
        {occasions.map((o, i) => (
          <Reveal key={o.id} as="article" id={o.id} className="scroll-mt-28">
            <div className={`grid items-center gap-8 lg:grid-cols-2 lg:gap-14 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
              <div className="relative">
                <div className="relative overflow-hidden rounded-[20px] border border-line shadow-lift">
                  <Image
                    src={o.image}
                    alt={`${o.name} portrait — studio sample`}
                    width={900}
                    height={1100}
                    sizes="(min-width: 1024px) 46vw, 92vw"
                    className="h-auto w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10" />
                </div>
                <div className="absolute -bottom-4 left-4 flex items-center gap-2 rounded-full border border-line bg-paper/95 px-3 py-1.5 shadow-soft backdrop-blur">
                  <span className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Signature</span>
                  <span className="text-[0.6875rem] font-medium text-ink">{o.signature}</span>
                </div>
              </div>

              <div>
                <p className="eyebrow">{o.kicker}</p>
                <h2 className="display-lg mt-2 text-[clamp(1.9rem,3.6vw,2.9rem)]">{o.name}</h2>
                <p className="mt-3 max-w-[30rem] text-[0.9375rem] leading-relaxed text-ink-mute">{o.blurb}</p>

                <div className="mt-6 flex items-center gap-2">
                  <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Palette</p>
                  <div className="flex gap-1">
                    {o.palette.map((c) => (
                      <span key={c} className="h-5 w-5 rounded-full border border-black/10" style={{ background: c }} title={c} />
                    ))}
                  </div>
                </div>

                <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Wardrobe</dt>
                    <dd className="mt-1 text-[0.8125rem] leading-snug text-ink">{o.dress}</dd>
                  </div>
                  <div>
                    <dt className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Recommended sets</dt>
                    <dd className="mt-1 flex flex-wrap gap-1">
                      {o.recommended.map((r) => (
                        <span key={r} className="rounded-full bg-bone-deep px-2 py-0.5 text-[0.625rem] font-medium text-ink-soft">{r.replace(/-/g, " ")}</span>
                      ))}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 rounded-2xl border border-line bg-paper p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-brass-deep">Pose card</p>
                    <Link href="/photoshoot" className="text-[0.625rem] font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-brass">
                      Shoot this look
                    </Link>
                  </div>
                  <ol className="mt-3 space-y-2">
                    {o.poses.map((p, idx) => (
                      <li key={p} className="flex gap-2.5 text-[0.8125rem] leading-snug text-ink-soft">
                        <span className="mt-px text-[0.625rem] font-semibold tabular-nums text-brass">{String(idx + 1).padStart(2, "0")}</span>
                        {p}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </Reveal>
        ))}
      </Section>

      <section className="border-t border-line bg-ink py-16 text-bone md:py-20">
        <div className="container-x flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-[30rem]">
            <h2 className="display-lg text-bone">Not sure which one your day is?</h2>
            <p className="mt-3 text-[0.875rem] leading-relaxed text-bone/70">
              Shoot in the studio with auto-detect on. Lumen will tell you which occasion the frame reads as,
              and which set would push it further.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/photoshoot" className="focus-ring inline-flex items-center justify-center rounded-full bg-bone px-5 py-3 text-[0.8125rem] font-semibold text-ink hover:bg-paper">
              Open the photo shoot
            </Link>
            <a href={`tel:${studio.phone.replace(/\s/g, "")}`} className="focus-ring inline-flex items-center justify-center rounded-full border border-bone/25 px-5 py-3 text-[0.8125rem] font-semibold text-bone hover:border-bone/50">
              Talk to the studio
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
