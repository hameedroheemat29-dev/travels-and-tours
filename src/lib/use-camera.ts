"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus =
  | "idle"
  | "requesting"
  | "live"
  | "denied"
  | "unavailable"
  | "error";

export type CameraApi = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: string | null;
  devices: MediaDeviceInfo[];
  activeDeviceId: string | null;
  start: (deviceId?: string) => Promise<void>;
  stop: () => void;
  switchCamera: () => Promise<void>;
  hasMultiple: boolean;
  /** true when the sandbox blocks getUserMedia */
  insecure: boolean;
  /** true when the app is running inside an <iframe> */
  framed: boolean;
  /** true when the embedding frame forbids camera access outright */
  blockedByFrame: boolean;
  /**
   * True when the browser agreed to hand us more than the old 720p ceiling.
   * The passport solve crops a head-and-shoulders box out of the middle of the
   * sensor, which at 720p is only ~80x107 real pixels — stretched nine times
   * over to fill the stage. Quantity of pixels is the only honest fix.
   */
  sharp: boolean;
};

/**
 * Is this document inside a frame?
 *
 * Reading `window.top` throws for a cross-origin parent, which is itself proof
 * of framing — hence the catch returning true rather than false.
 */
export function detectFramed(win: Window | null = typeof window === "undefined" ? null : window): boolean {
  if (!win) return false;
  try {
    return win.self !== win.top;
  } catch {
    return true;
  }
}

export function useCamera(): CameraApi {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [insecure, setInsecure] = useState(false);
  const [framed, setFramed] = useState(false);
  const [blockedByFrame, setBlockedByFrame] = useState(false);
  const [sharp, setSharp] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setInsecure(!window.isSecureContext);

    /*
     * Cross-origin iframes only get a camera when the embedding page grants it
     * with allow="camera". Preview panes and embedded dashboards frequently
     * don't, and the resulting NotAllowedError is indistinguishable from a user
     * clicking "block" — except that the usual advice ("check your address
     * bar") is impossible to follow from inside the frame. Detect the frame so
     * the studio can say something useful and offer a way out.
     */
    const isFramed = detectFramed();
    setFramed(isFramed);

    // Chromium exposes camera permission in a frame. "denied" here means the
    // policy forbids it, not that the visitor said no.
    const perms = navigator.permissions;
    if (isFramed && perms?.query) {
      perms
        .query({ name: "camera" as PermissionName })
        .then((status) => {
          if (status.state === "denied") setBlockedByFrame(true);
        })
        .catch(() => undefined);
    }
    const onDeviceChange = () => {
      navigator.mediaDevices?.enumerateDevices().then((list) => {
        setDevices(list.filter((d) => d.kind === "videoinput"));
      }).catch(() => undefined);
    };
    onDeviceChange();
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
    };
  }, []);

  /**
   * Attach the live stream to whichever <video> is currently mounted.
   *
   * start() can finish before React has committed the element (the stage swaps
   * layouts when the camera comes up), so binding srcObject inline is not
   * enough — videoRef.current may still be null. This effect re-binds whenever
   * the status settles, and playback is retried because some engines reject
   * play() on a detached element.
   */
  const bind = useCallback(async () => {
    const el = videoRef.current;
    const stream = streamRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = true;
    el.playsInline = true;
    el.setAttribute("playsinline", "");
    try {
      await el.play();
    } catch {
      /* autoplay can be deferred until the element is in the document */
    }
  }, []);

  useEffect(() => {
    if (status === "live") void bind();
  }, [bind, status]);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("idle");
  }, []);

  const start = useCallback(
    async (deviceId?: string) => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setStatus("unavailable");
        setError(
          "This browser doesn't expose a camera API. Try Chrome, Safari or Edge over https.",
        );
        return;
      }
      setStatus("requesting");
      setError(null);
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());

        /*
         * Ask for resolution in descending order and take the first the device
         * will actually give us.
         *
         * The old ceiling was 1280x720, and that is a quiet ceiling on quality:
         * the passport crop is a head-and-shoulders box, roughly 80x107 real
         * pixels at 720p, blown up to fill a 760-wide stage. No amount of CSS
         * sharpening rescues that. Most phones and modern webcams will hand
         * over 1920x1080 or more when asked, which takes the same crop to
         * 120x160 and up — a third of the enlargement.
         *
         * OverconstrainedError means the device cannot meet the request, so we
         * step down rather than dead-ending the whole studio on a webcam that
         * only does 720p.
         */
        const device = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" };
        const ladder: MediaTrackConstraints[] = [
          { ...device, width: { ideal: 1920 }, height: { ideal: 1080 }, aspectRatio: { ideal: 16 / 9 } },
          { ...device, width: { ideal: 1600 }, height: { ideal: 1200 }, aspectRatio: { ideal: 4 / 3 } },
          { ...device, width: { ideal: 1280 }, height: { ideal: 720 }, aspectRatio: { ideal: 16 / 9 } },
        ];
        let stream: MediaStream | null = null;
        let lastErr: unknown = null;
        for (const video of ladder) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
            break;
          } catch (e) {
            lastErr = e;
            // A refused permission is not a resolution problem — stop asking.
            const name = (e as DOMException)?.name;
            if (name === "NotAllowedError" || name === "SecurityError" || name === "NotFoundError") throw e;
          }
        }
        if (!stream) {
          // Running the whole ladder out means no resolution suited this
          // device. "overconstrained" is an API word, not something to show a
          // person in a photo booth.
          const name = (lastErr as DOMException)?.name;
          if (name === "OverconstrainedError") {
            setStatus("error");
            setError("This camera won't share a picture size the studio can use. Try another camera or browser.");
            return;
          }
          throw lastErr ?? new Error("No camera available");
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (!track) {
          setStatus("unavailable");
          setError("That camera reported no video track. Try another device.");
          return;
        }
        // A track can be handed to us already ended (device unplugged mid-request)
        // or die later; either way the UI must stop claiming it is live.
        track.addEventListener("ended", () => {
          if (streamRef.current === stream) {
            streamRef.current = null;
            setStatus("idle");
            setError("The camera stopped. Turn it on again when you're ready.");
          }
        });
        if (track.readyState === "ended") {
          setStatus("unavailable");
          setError("That camera stopped before it started. Try again, or use another one.");
          return;
        }
        const settings = track.getSettings();
        if (settings.deviceId) setActiveDeviceId(settings.deviceId);
        setSharp((settings.width ?? 0) >= 1600 || (settings.height ?? 0) >= 1000);
        // Best-effort immediate attach; the effect above retries once React has
        // committed the <video> if it wasn't mounted yet.
        const el = videoRef.current;
        if (el) {
          el.srcObject = stream;
          el.muted = true;
          el.playsInline = true;
          el.setAttribute("playsinline", "");
          await el.play().catch(() => undefined);
        }
        const list = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
        setDevices(list.filter((d) => d.kind === "videoinput"));
        setStatus("live");
      } catch (e) {
        const err = e as DOMException;
        if (err.name === "NotAllowedError" || err.name === "SecurityError") {
          setStatus("denied");
          // Inside a frame the block is the parent's policy, not the visitor's
          // choice — telling them to fix it in an address bar would be a lie.
          if (detectFramed()) {
            setBlockedByFrame(true);
            setError(
              "This embedded preview doesn't allow camera access. Open the studio in its own tab and the lens will work.",
            );
          } else {
            setError(
              "Camera permission was declined. Allow access in your browser's address bar and try again.",
            );
          }
        } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
          setStatus("unavailable");
          setError("No camera was found on this device.");
        } else if (err.name === "NotReadableError") {
          setStatus("error");
          setError("The camera is in use by another app. Close the other app and try again.");
        } else {
          setStatus("error");
          setError(err.message || "The camera could not be started.");
        }
      }
    },
    [],
  );

  const switchCamera = useCallback(async () => {
    const list = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
    const cams = list.filter((d) => d.kind === "videoinput");
    setDevices(cams);
    if (cams.length < 2) return;
    const idx = cams.findIndex((c) => c.deviceId === activeDeviceId);
    const next = cams[(idx + 1) % cams.length];
    await start(next.deviceId);
  }, [activeDeviceId, start]);

  useEffect(() => () => stop(), [stop]);

  return {
    videoRef,
    status,
    error,
    devices,
    activeDeviceId,
    start,
    stop,
    switchCamera,
    hasMultiple: devices.length > 1,
    insecure,
    framed,
    blockedByFrame,
    sharp,
  };
}
