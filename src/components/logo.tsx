export default function Logo({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="16" cy="16" r="15" stroke="currentColor" strokeOpacity="0.28" />
        <circle cx="16" cy="16" r="10.5" stroke="currentColor" strokeOpacity="0.5" strokeDasharray="1.5 3" />
        <path
          d="M16 6.6c2.6 3.3 4.2 6 4.2 9.4a4.2 4.2 0 1 1-8.4 0c0-3.4 1.6-6.1 4.2-9.4Z"
          fill="currentColor"
          fillOpacity="0.92"
        />
        <circle cx="16" cy="16.4" r="1.5" fill="var(--color-bone, #f7f2ea)" />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[1.22rem] font-normal tracking-[-0.02em]">Lumen</span>
          <span className="mt-[3px] text-[0.5rem] font-semibold uppercase tracking-[0.26em] text-ink-mute">
            Portrait Studio
          </span>
        </span>
      )}
    </span>
  );
}
