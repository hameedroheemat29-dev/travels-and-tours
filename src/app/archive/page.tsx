import type { Metadata } from "next";
import Archive from "@/components/archive";

export const metadata: Metadata = {
  title: "Your archive — recent captures",
  description:
    "Every frame you've taken in the Lumen studio, stored only in this browser. Download again, compare, or clear the archive.",
  robots: { index: false },
};

export default function ArchivePage() {
  return <Archive />;
}
