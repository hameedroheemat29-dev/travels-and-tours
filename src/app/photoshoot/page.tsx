import type { Metadata } from "next";
import PhotoShoot from "@/components/photoshoot";

export const metadata: Metadata = {
  title: "Photo Shoot — twenty studio backdrops, stills and moving portraits",
  description:
    "Shoot stills and moving portraits in the browser on twenty curated studio backdrops. The studio classifies wedding, birthday, corporate, milestone and family frames, coaches posture as you go, and records short studio clips on your device.",
};

export default function PhotoShootPage() {
  return <PhotoShoot />;
}
