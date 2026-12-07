import Link from "next/link";

export default function NotFound() {
  return (
    <div className="relative flex min-h-[80svh] items-center overflow-hidden bg-ink">
      <div className="grain absolute inset-0 opacity-40" aria-hidden="true" />
      <div className="container-x relative">
        <p className="eyebrow text-brass-light">Frame not found</p>
        <h1 className="display-xl mt-4 max-w-[36rem] text-bone">
          This one didn&apos;t <span className="italic text-brass-light">develop</span>.
        </h1>
        <p className="mt-5 max-w-[30rem] text-[0.9375rem] leading-relaxed text-bone/70">
          The page you asked for isn&apos;t in the archive. The studio, however, is still open.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className="focus-ring inline-flex items-center justify-center rounded-full bg-bone px-5 py-3 text-[0.8125rem] font-semibold text-ink hover:bg-paper">
            Back to the studio
          </Link>
          <Link href="/passport" className="focus-ring inline-flex items-center justify-center rounded-full border border-bone/25 px-5 py-3 text-[0.8125rem] font-semibold text-bone hover:border-bone/50">
            Take a passport photo
          </Link>
        </div>
      </div>
    </div>
  );
}
