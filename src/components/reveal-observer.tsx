"use client";

import { useEffect, useRef } from "react";

/**
 * Progressive disclosure on scroll. Adds `.is-visible` to every `.reveal`
 * inside the tree, one observer per section to keep things cheap.
 */
export default function RevealObserver() {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    // Only now do revealed sections start hidden — see globals.css.
    document.documentElement.classList.add("js-ready");
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((n) => n.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.08 },
    );
    nodes.forEach((n) => io.observe(n));
    // Anything already on screen should not wait for a scroll nudge.
    requestAnimationFrame(() => {
      nodes.forEach((n) => {
        if (n.getBoundingClientRect().top < window.innerHeight) n.classList.add("is-visible");
      });
    });
    return () => io.disconnect();
  }, []);
  return null;
}
