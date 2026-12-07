"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "./logo";
import { navLinks, studio } from "@/lib/studio";
import { cn } from "@/lib/classes";

export default function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const inStudio = pathname.startsWith("/passport") || pathname.startsWith("/photoshoot");

  return (
    <>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 transition-all duration-500",
          scrolled || inStudio
            ? "border-b border-line/80 bg-bone/85 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <div className="container-x flex h-[72px] items-center justify-between gap-6">
          <Link href="/" className="focus-ring rounded-sm py-1" aria-label="Lumen Portrait Studio — home">
            <Logo />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {navLinks.map((l) => {
              const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={cn(
                    "focus-ring relative rounded-full px-3.5 py-2 text-[0.8125rem] font-medium tracking-[0.005em] transition-colors",
                    active ? "text-ink" : "text-ink-mute hover:text-ink",
                  )}
                >
                  {l.label}
                  {active && (
                    <span className="absolute inset-x-3.5 -bottom-[1px] h-px bg-brass" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href={`tel:${studio.phone.replace(/\s/g, "")}`}
              className="focus-ring hidden rounded-full px-3 py-2 text-[0.8125rem] font-medium text-ink-mute transition-colors hover:text-ink xl:block"
            >
              {studio.phone}
            </a>
            <Link
              href="/passport"
              className="focus-ring group hidden items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[0.8125rem] font-semibold text-bone transition-colors hover:bg-ink-soft sm:inline-flex"
            >
              Enter studio
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" className="transition-transform duration-300 group-hover:translate-x-0.5">
                <path d="M2 7h9M7.5 3 11.5 7l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              className="focus-ring -mr-1 grid h-10 w-10 place-items-center rounded-full text-ink lg:hidden"
            >
              <span className="relative block h-3 w-5">
                <span
                  className={cn(
                    "absolute left-0 block h-px w-5 bg-current transition-all duration-300",
                    open ? "top-1.5 rotate-45" : "top-0",
                  )}
                />
                <span
                  className={cn(
                    "absolute left-0 top-3 block h-px w-5 bg-current transition-all duration-300",
                    open ? "-translate-y-1.5 -rotate-45" : "",
                  )}
                />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile sheet */}
      <div
        id="mobile-menu"
        className={cn(
          "fixed inset-0 z-40 transition-opacity duration-300 lg:hidden",
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!open}
      >
        <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={() => setOpen(false)} />
        <div
          className={cn(
            "absolute inset-x-0 top-[72px] mx-3 overflow-hidden rounded-2xl border border-line bg-paper shadow-lift transition-all duration-400",
            open ? "translate-y-0 opacity-100" : "-translate-y-3 opacity-0",
          )}
        >
          <nav className="flex flex-col p-2" aria-label="Mobile">
            {navLinks.map((l, i) => (
              <Link
                key={l.href}
                href={l.href}
                className="flex items-baseline justify-between rounded-xl px-4 py-3.5 text-[0.95rem] font-medium text-ink transition-colors hover:bg-bone-deep/60"
              >
                <span>{l.label}</span>
                <span className="text-[0.625rem] font-semibold tracking-[0.2em] text-ink-mute">
                  0{i + 1}
                </span>
              </Link>
            ))}
          </nav>
          <div className="border-t border-line p-3">
            <Link
              href="/passport"
              className="flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3.5 text-sm font-semibold text-bone"
            >
              Enter the studio
            </Link>
            <div className="mt-3 flex items-center justify-between px-1.5 pb-1 text-[0.6875rem] text-ink-mute">
              <span>{studio.city}, Nigeria</span>
              <a href={`mailto:${studio.email}`} className="underline decoration-line underline-offset-4">
                {studio.email}
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
