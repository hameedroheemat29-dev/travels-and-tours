import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { studio, testimonials } from "@/lib/studio";
import { Eyebrow, Reveal } from "@/components/ui";
import RevealObserver from "@/components/reveal-observer";
import BookingForm from "@/components/booking-form";

export const metadata: Metadata = {
  title: "Visit the studio — Victoria Island, Lagos",
  description:
    "Lumen Portrait Studio: 12B Adeola Odeku Street, Victoria Island, Lagos. Hours, directions, printing services and appointments for passport and portrait sittings.",
};

const services = [
  { t: "Passport & visa photographs", d: "ICAO-compliant, printed while you wait. Two copies plus your digital file, guaranteed or re-shot free.", p: "From ₦3,500" },
  { t: "Portrait sitting", d: "Forty-five minutes, two sets, best-of selection. One retouched image and the full untethered gallery.", p: "From ₦45,000" },
  { t: "Occasion commission", d: "Weddings, naming ceremonies and milestone events, in-studio or on location.", p: "By quote" },
  { t: "Business headshots", d: "Half-day rate for teams of five or more, including on-site lighting.", p: "From ₦18,000 / person" },
];

export default function StudioPage() {
  return (
    <>
      <RevealObserver />
      <section className="relative overflow-hidden bg-ink pb-16 pt-32 md:pb-24 md:pt-40">
        <Image src="/img/studio-hero.jpg" alt="" fill sizes="100vw" className="object-cover object-center opacity-55" priority />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/95 via-ink/80 to-ink/30" />
        <div className="container-x relative">
          <Eyebrow className="text-brass-light">Victoria Island · {studio.since}</Eyebrow>
          <h1 className="display-xl mt-4 max-w-[38rem] text-bone">
            A working room, not a <span className="italic text-brass-light">set</span>.
          </h1>
          <p className="mt-5 max-w-[32rem] text-[0.9375rem] leading-relaxed text-bone/70">
            Nine-metre ceilings, two north windows and a paper roll that has probably seen your ID photo before.
            The browser studio is how we work when you can't come in — the room is for when you can.
          </p>
        </div>
      </section>

      <section className="container-x py-14 md:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <h2 className="display-lg text-[clamp(1.8rem,3.4vw,2.6rem)]">Visit</h2>
            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div>
                <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Address</p>
                <address className="mt-1.5 not-italic text-[0.9375rem] leading-relaxed">{studio.address}</address>
                <a
                  href="https://maps.google.com/?q=Adeola+Odeku+Street,+Victoria+Island,+Lagos"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-[0.75rem] font-semibold text-brass-deep underline decoration-brass/40 underline-offset-4 hover:decoration-brass"
                >
                  Open in Maps
                  <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M4 10L10 4M5 4h5v5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </a>
              </div>
              <div>
                <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Hours</p>
                <ul className="mt-1.5 space-y-1 text-[0.875rem]">
                  {studio.hours.map((h) => (
                    <li key={h.d} className="flex justify-between gap-4 border-b border-line/60 pb-1 last:border-0">
                      <span className="text-ink-mute">{h.d}</span>
                      <span className="tabular-nums">{h.h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Phone</p>
                <a href={`tel:${studio.phone.replace(/\s/g, "")}`} className="mt-1.5 block text-[0.9375rem] hover:text-brass-deep">{studio.phone}</a>
              </div>
              <div>
                <p className="text-[0.5625rem] font-semibold uppercase tracking-[0.16em] text-ink-mute">Email</p>
                <a href={`mailto:${studio.email}`} className="mt-1.5 block text-[0.9375rem] hover:text-brass-deep">{studio.email}</a>
              </div>
            </div>

            <div className="mt-9 overflow-hidden rounded-2xl border border-line bg-paper">
              <div className="relative aspect-[16/9] w-full bg-bone-deep">
                <div
                  className="absolute inset-0 opacity-[0.55]"
                  style={{
                    backgroundImage:
                      "linear-gradient(to right, rgba(23,19,16,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(23,19,16,0.08) 1px, transparent 1px)",
                    backgroundSize: "42px 42px",
                  }}
                  aria-hidden="true"
                />
                <svg className="absolute inset-0 h-full w-full" viewBox="0 0 800 450" fill="none" aria-hidden="true">
                  <path d="M-20 300 C 140 300, 180 250, 320 250 S 520 320, 620 300 S 760 210, 840 220" stroke="#c9b598" strokeWidth="16" strokeLinecap="round" />
                  <path d="M-20 300 C 140 300, 180 250, 320 250 S 520 320, 620 300 S 760 210, 840 220" stroke="#f7f2ea" strokeWidth="2" strokeDasharray="10 12" />
                  <path d="M420 -20 C 430 90, 500 140, 470 260 S 400 380, 420 470" stroke="#e2d8c9" strokeWidth="12" />
                  <rect x="330" y="150" width="120" height="92" rx="6" fill="#e2d8c9" />
                  <text x="390" y="205" textAnchor="middle" fontSize="13" fill="#6b5f53" fontFamily="ui-sans-serif, system-ui">12B</text>
                </svg>
                <div className="absolute left-[41%] top-[30%] -translate-x-1/2 -translate-y-full">
                  <div className="relative">
                    <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brass/30" aria-hidden="true" />
                    <span className="relative grid h-8 w-8 place-items-center rounded-full border border-paper bg-ink text-bone shadow-lift">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z" stroke="currentColor" strokeWidth="1.5" />
                        <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.5" />
                      </svg>
                    </span>
                  </div>
                </div>
                <span className="absolute bottom-3 right-3 rounded-full bg-paper/90 px-2.5 py-1 text-[0.5625rem] font-semibold uppercase tracking-[0.12em] text-ink-mute backdrop-blur">
                  Schematic · not to scale
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
                <p className="text-[0.75rem] text-ink-mute">Street parking after 18:00. Two minutes from Adeola Odeku roundabout.</p>
                <a href="https://maps.google.com/?q=Adeola+Odeku+Street,+Victoria+Island,+Lagos" target="_blank" rel="noopener noreferrer" className="focus-ring text-[0.75rem] font-semibold text-brass-deep">
                  Get directions →
                </a>
              </div>
            </div>
          </div>

          <div>
            <BookingForm />
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-bone-deep/50 py-14 md:py-20">
        <div className="container-x">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow>Rate card</Eyebrow>
              <h2 className="display-lg mt-3 text-[clamp(1.7rem,3vw,2.3rem)]">What a sitting costs.</h2>
            </div>
            <p className="max-w-[22rem] text-[0.8125rem] leading-relaxed text-ink-mute">
              Printing, retouching and the digital file are included unless noted. Card and transfer accepted.
            </p>
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((s, i) => (
              <Reveal key={s.t} delay={i * 60} className="flex h-full flex-col justify-between rounded-2xl border border-line bg-paper p-4">
                <div>
                  <h3 className="text-[0.9375rem] font-medium leading-snug">{s.t}</h3>
                  <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-mute">{s.d}</p>
                </div>
                <p className="mt-4 border-t border-line pt-3 text-[0.8125rem] font-semibold text-brass-deep">{s.p}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="container-x py-14 md:py-20">
        <div className="grid gap-8 md:grid-cols-3">
          {testimonials.map((t, i) => (
            <Reveal key={t.name} delay={i * 60}>
              <figure className="flex h-full flex-col justify-between rounded-2xl border border-line bg-paper p-5">
                <blockquote className="text-[0.875rem] leading-relaxed text-ink-soft">
                  <span className="font-display text-[1.5rem] leading-none text-brass/50" aria-hidden="true">“</span>
                  {t.quote}
                </blockquote>
                <figcaption className="mt-4 text-[0.6875rem] text-ink-mute">
                  <span className="font-medium text-ink">{t.name}</span> · {t.detail}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-paper p-5">
          <div>
            <p className="text-[0.9375rem] font-medium">Can&apos;t make it in person?</p>
            <p className="mt-1 text-[0.8125rem] text-ink-mute">The browser studio is open now — and so is the passport space.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/passport" className="focus-ring rounded-full bg-ink px-4 py-2.5 text-[0.75rem] font-semibold text-bone hover:bg-ink-soft">Passport space</Link>
            <Link href="/photoshoot" className="focus-ring rounded-full border border-line px-4 py-2.5 text-[0.75rem] font-medium hover:border-brass">Photo shoot</Link>
          </div>
        </div>
      </section>
    </>
  );
}
