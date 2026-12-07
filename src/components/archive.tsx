"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { deleteCapture, listCaptures, type Capture } from "@/lib/print";
import { cn } from "@/lib/classes";

/** A clip player that owns exactly one object URL for the blob's lifetime. */
function ClipThumb({ blob, label }: { blob: Blob; label: string }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <video
      src={url}
      muted
      loop
      playsInline
      controls
      preload="metadata"
      aria-label={label}
      className="h-full w-full bg-ink object-cover"
    />
  );
}

export default function Archive() {
  const [items, setItems] = useState<Capture[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(async () => {
    const list = await listCaptures();
    setItems(list);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (id: string) => {
    await deleteCapture(id);
    setConfirming(null);
    void load();
  };

  const clearAll = async () => {
    if (!items) return;
    for (const i of items) await deleteCapture(i.id);
    void load();
  };

  const download = (c: Capture) => {
    const a = document.createElement("a");
    if (c.blob) {
      a.href = URL.createObjectURL(c.blob);
      const ext = (c.mimeType ?? "video/webm").includes("mp4") ? "mp4" : "webm";
      a.download = `lumen-clip-${c.id}.${ext}`;
      a.click();
      // give the browser a beat to start the save before revoking
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      return;
    }
    a.href = c.dataUrl;
    a.download = `lumen-${c.mode}-${c.id}.jpg`;
    a.click();
  };

  return (
    <div className="bg-bone pt-[72px]">
      <div className="container-x py-10 md:py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Contact sheet</p>
            <h1 className="display-lg mt-3 text-[clamp(1.9rem,4vw,2.8rem)]">Your archive</h1>
            <p className="mt-2 max-w-[34rem] text-[0.875rem] leading-relaxed text-ink-mute">
              Frames from this browser, stored in IndexedDB. Nothing is synced, nothing is uploaded — clearing your
              browser data clears this page too.
            </p>
          </div>
          {items && items.length > 0 && (
            <button
              type="button"
              onClick={() => void clearAll()}
              className="focus-ring rounded-full border border-line px-3.5 py-2 text-[0.75rem] font-medium text-ink-mute transition-colors hover:border-ember/50 hover:text-ember"
            >
              Clear archive
            </button>
          )}
        </div>

        {items === null && (
          <div className="mt-10 flex items-center gap-3 text-[0.8125rem] text-ink-mute">
            <span className="h-3 w-3 animate-spin-slow rounded-full border border-line border-t-brass" aria-hidden="true" />
            Reading the contact sheet…
          </div>
        )}

        {items && items.length === 0 && (
          <div className="mt-10 rounded-2xl border border-dashed border-line bg-paper/60 px-6 py-16 text-center">
            <p className="font-display text-[1.4rem]">No frames yet.</p>
            <p className="mx-auto mt-2 max-w-[26rem] text-[0.8125rem] leading-relaxed text-ink-mute">
              Take a passport photograph or shoot a portrait and it will appear here, ready to download again.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/passport" className="focus-ring rounded-full bg-ink px-4 py-2.5 text-[0.75rem] font-semibold text-bone hover:bg-ink-soft">
                Passport space
              </Link>
              <Link href="/photoshoot" className="focus-ring rounded-full border border-line px-4 py-2.5 text-[0.75rem] font-medium hover:border-brass">
                Photo shoot
              </Link>
            </div>
          </div>
        )}

        {items && items.length > 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((c) => (
              <figure key={c.id} className="group overflow-hidden rounded-2xl border border-line bg-paper shadow-soft">
                <div className="relative aspect-[4/5] overflow-hidden bg-bone-deep">
                  {c.blob ? (
                    <ClipThumb blob={c.blob} label={c.label} />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={c.dataUrl} alt={c.label} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
                  )}
                  <span
                    className={cn(
                      "pointer-events-none absolute left-2.5 top-2.5 rounded-full px-2 py-0.5 text-[0.5rem] font-semibold uppercase tracking-[0.12em] backdrop-blur",
                      c.mode === "passport" ? "bg-sage/85 text-bone" : "bg-ink/70 text-bone",
                    )}
                  >
                    {c.mode === "passport" ? "Passport" : c.mode === "clip" ? "Clip" : "Portrait"}
                  </span>
                </div>
                <figcaption className="p-3">
                  <p className="truncate text-[0.8125rem] font-medium">{c.label}</p>
                  <p className="mt-0.5 text-[0.625rem] text-ink-mute">
                    {new Date(c.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    {c.meta?.seconds ? ` · ${c.meta.seconds}s` : ""}
                    {c.meta?.size ? ` · ${c.meta.size}` : ""}
                  </p>
                  <div className="mt-2.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => download(c)}
                      className="focus-ring flex-1 rounded-lg bg-ink px-2 py-1.5 text-[0.6875rem] font-semibold text-bone hover:bg-ink-soft"
                    >
                      Download
                    </button>
                    {confirming === c.id ? (
                      <button
                        type="button"
                        onClick={() => void remove(c.id)}
                        className="focus-ring rounded-lg border border-ember/40 px-2 py-1.5 text-[0.6875rem] font-semibold text-ember"
                      >
                        Sure?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirming(c.id)}
                        className="focus-ring rounded-lg border border-line px-2 py-1.5 text-[0.6875rem] font-medium text-ink-mute hover:border-ember/40 hover:text-ember"
                        aria-label={`Delete ${c.label}`}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        <p className="mt-10 text-[0.6875rem] leading-relaxed text-ink-mute">
          Stills are stored as reference copies; clips keep their original video data. Full-resolution files are
          produced at export time in the passport and photo shoot spaces — download them there for print.
        </p>
      </div>
    </div>
  );
}
