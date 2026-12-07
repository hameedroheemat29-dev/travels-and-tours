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
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : {
                facingMode: "user",
                width: { ideal: 1280 },
                height: { ideal: 720 },
                aspectRatio: { ideal: 4 / 3 },
              },
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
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
  };
}
