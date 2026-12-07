"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A message with a shelf life.
 *
 * The studios surface feedback ("Exported 600 × 800 px", "That file isn't an
 * image") in a toast pinned to the bottom of the viewport — which on a phone is
 * exactly where the shutter sits. Leaving it up forever meant a visible dead
 * zone over the controls, so every message clears itself.
 */
export function useToast(timeout = 5200) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setMessage(null);
  }, []);

  const show = useCallback(
    (text: string | null) => {
      if (timer.current) clearTimeout(timer.current);
      if (text === null) {
        setMessage(null);
        return;
      }
      setMessage(text);
      // Longer messages get proportionally longer on screen.
      timer.current = setTimeout(() => setMessage(null), Math.min(9000, timeout + text.length * 28));
    },
    [timeout],
  );

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { message, show, clear };
}
