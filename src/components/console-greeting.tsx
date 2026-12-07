"use client";

import { useEffect } from "react";

/**
 * A quiet hello for the technically curious.
 * Nothing here touches user data — it's a studio signature.
 */
export default function ConsoleGreeting() {
  useEffect(() => {
    try {
      const seen = sessionStorage.getItem("lumen.greeted");
      if (seen) return;
      sessionStorage.setItem("lumen.greeted", "1");
      const brand = "color:#a97b3f;font-weight:700;font-size:13px;letter-spacing:.18em";
      const body = "color:#6b5f53;font-size:12px";
      console.log("%cLUMEN PORTRAIT STUDIO", brand);
      console.log(
        "%cCamera, face detection, background segmentation and occasion classification run on this device.\nNo image ever leaves your browser. — Studio engineering",
        body,
      );
    } catch {
      /* ignore */
    }
  }, []);
  return null;
}
