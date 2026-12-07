import type { ReactNode } from "react";
import { cn } from "@/lib/classes";

export function Section({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("container-x py-16 md:py-24", className)}>
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("eyebrow flex items-center gap-2.5", className)}>
      <span className="inline-block h-px w-7 bg-brass/60" aria-hidden="true" />
      {children}
    </p>
  );
}

export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = "div",
  id,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  id?: string;
  as?: "div" | "li" | "section" | "article";
}) {
  return (
    <Tag id={id} className={cn("reveal", className)} style={{ ["--reveal-delay" as string]: `${delay}ms` }}>
      {children}
    </Tag>
  );
}

export function Pill({ children, tone = "bone" }: { children: ReactNode; tone?: "bone" | "brass" | "ink" | "sage" }) {
  const tones = {
    bone: "border-line bg-paper/70 text-ink-mute",
    brass: "border-brass/30 bg-brass/10 text-brass-deep",
    ink: "border-ink/15 bg-ink text-bone",
    sage: "border-sage/30 bg-sage/10 text-sage",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.625rem] font-semibold uppercase tracking-[0.12em]", tones[tone])}>
      {children}
    </span>
  );
}
