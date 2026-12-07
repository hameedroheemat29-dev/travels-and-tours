import type { Metadata } from "next";
import PassportStudio from "@/components/passport-studio";

export const metadata: Metadata = {
  title: "Passport Space — ICAO-compliant photos with a speaking coach",
  description:
    "Take passport and visa photos in your browser. Ada, the studio director, speaks you into the correct posture while the checklist verifies head height, eye line, exposure and background compliance.",
};

export default function PassportPage() {
  return <PassportStudio />;
}
