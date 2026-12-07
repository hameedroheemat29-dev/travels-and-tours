import type { Metadata, Viewport } from "next";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import SiteFooter from "@/components/site-footer";
import ConsoleGreeting from "@/components/console-greeting";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Lumen Portrait Studio — Passport, Photo Shoot & Portraits in Lagos",
    template: "%s · Lumen Portrait Studio",
  },
  description:
    "A working studio you can enter from your browser. Take ICAO-compliant passport photos with a speaking posture guide, or shoot portraits on twenty curated studio backdrops. Everything runs on your device.",
  keywords: [
    "passport photo Lagos",
    "passport photo online Nigeria",
    "photo studio",
    "portrait studio Lagos",
    "ICAO passport photo",
    "wedding portrait",
  ],
  openGraph: {
    title: "Lumen Portrait Studio",
    description:
      "Passport photos with a speaking coach, and portraits on twenty studio backdrops — all in your browser.",
    type: "website",
    locale: "en_NG",
    images: ["/img/studio-hero.jpg"],
  },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#f7f2ea",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-sm focus:text-bone"
        >
          Skip to content
        </a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
        <ConsoleGreeting />
      </body>
    </html>
  );
}
