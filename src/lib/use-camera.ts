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
};

export function useCamera(): CameraApi {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [insecure, setInsecure] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setInsecure(!window.isSecureContext);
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
        const settings = track.getSettings();
        if (settings.deviceId) setActiveDeviceId(settings.deviceId);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.muted = true;
          videoRef.current.playsInline = true;
          await videoRef.current.play().catch(() => undefined);
        }
        const list = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
        setDevices(list.filter((d) => d.kind === "videoinput"));
        setStatus("live");
      } catch (e) {
        const err = e as DOMException;
        if (err.name === "NotAllowedError" || err.name === "SecurityError") {
          setStatus("denied");
          setError("Camera permission was declined. Allow access in your browser's address bar and try again.");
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
  };
}
