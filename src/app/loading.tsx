export default function Loading() {
  return (
    <div className="grid min-h-[70svh] place-items-center bg-bone">
      <div className="flex flex-col items-center gap-4">
        <span className="relative grid h-12 w-12 place-items-center">
          <span className="absolute inset-0 animate-spin-slow rounded-full border border-line border-t-brass" aria-hidden="true" />
          <span className="h-2 w-2 rounded-full bg-brass" aria-hidden="true" />
        </span>
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-ink-mute">
          Lighting the set
        </p>
      </div>
    </div>
  );
}
