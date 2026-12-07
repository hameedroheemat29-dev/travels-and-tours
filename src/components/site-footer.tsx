import Link from "next/link";
import Logo from "./logo";
import { studio, navLinks } from "@/lib/studio";

export default function SiteFooter() {
  return (
    <footer className="relative mt-24 overflow-hidden border-t border-line bg-bone-deep">
      <div className="container-x grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr_1.1fr] md:py-20">
        <div>
          <Logo />
          <p className="mt-5 max-w-[24rem] text-sm leading-relaxed text-ink-mute">
            A portrait and passport studio in {studio.city} — and a browser studio that travels with you.
            Light, framing and posture, guided by a voice.
          </p>
          <div className="mt-6 flex items-center gap-3">
            {[
              { label: "Instagram", href: "#" },
              { label: "Pinterest", href: "#" },
              { label: "TikTok", href: "#" },
            ].map((s) => (
              <a
                key={s.label}
                href={s.href}
                className="focus-ring rounded-full border border-line px-3 py-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-mute transition-colors hover:border-brass hover:text-brass-deep"
              >
                {s.label}
              </a>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-ink-mute">Studio</h3>
          <ul className="mt-4 space-y-2.5">
            {navLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-sm text-ink transition-colors hover:text-brass-deep">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-ink-mute">Sittings</h3>
          <ul className="mt-4 space-y-2.5 text-sm text-ink">
            <li><Link href="/passport" className="transition-colors hover:text-brass-deep">Passport &amp; visa</Link></li>
            <li><Link href="/photoshoot" className="transition-colors hover:text-brass-deep">Portrait session</Link></li>
            <li><Link href="/gallery" className="transition-colors hover:text-brass-deep">Occasion gallery</Link></li>
            <li><Link href="/studio" className="transition-colors hover:text-brass-deep">Book the room</Link></li>
            <li><Link href="/archive" className="transition-colors hover:text-brass-deep">Your archive</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-ink-mute">Visit</h3>
          <address className="mt-4 not-italic text-sm leading-relaxed text-ink">
            {studio.address}
          </address>
          <a href={`tel:${studio.phone.replace(/\s/g, "")}`} className="mt-3 block text-sm text-ink transition-colors hover:text-brass-deep">
            {studio.phone}
          </a>
          <a href={`mailto:${studio.email}`} className="block text-sm text-ink transition-colors hover:text-brass-deep">
            {studio.email}
          </a>
          <ul className="mt-4 space-y-1 text-[0.8125rem] text-ink-mute">
            {studio.hours.map((h) => (
              <li key={h.d} className="flex justify-between gap-4">
                <span>{h.d}</span>
                <span className="tabular-nums">{h.h}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="container-x flex flex-col gap-3 py-6 text-[0.6875rem] text-ink-mute sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {studio.fullName}. {studio.since}. All rights reserved.</p>
          <p className="max-w-[42rem]">
            Camera, face detection and scene classification run entirely in your browser. Images are never uploaded.
            Passport dimensions follow ICAO 9303 and published authority guidance — always confirm with the issuing office.
          </p>
        </div>
      </div>
    </footer>
  );
}
