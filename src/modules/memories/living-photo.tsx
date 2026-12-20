"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ThemeName } from "@/lib/themes";

type Connection = EventTarget & { saveData?: boolean; downlink?: number; effectiveType?: string };

type Props = { theme: ThemeName; paused?: boolean; immersive?: boolean };
const touchLayout = "(max-width: 640px), (hover: none) and (pointer: coarse)";
function subscribeLayout(change: () => void) {
  const media = matchMedia(touchLayout);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const mobileLayout = () => matchMedia(touchLayout).matches;
const posterFirst = () => true;

export function LivingPhoto(props: Props) {
  const mobile = useSyncExternalStore(subscribeLayout, mobileLayout, posterFirst);
  return mobile ? props.immersive ? null : <MotionPrint {...props} /> : <DesktopFilm {...props} />;
}

// Real scene movement, delivered as an image. Mobile browsers have no video to
// promote into a player, even before hydration or when autoplay is disabled.
function MotionPrint({theme, paused}: Props) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const surface = host.current;
    if (!surface || paused) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    let visible = false, picture: HTMLPictureElement | null = null;
    function clear() {
      if (!picture) return;
      const img = picture.querySelector("img");
      picture.remove(); picture = null;
      if (img) { img.onload = img.onerror = null; img.remove(); img.removeAttribute("src"); }
    }
    function sync() {
      if (!visible || document.hidden || reduced.matches || connection?.saveData || connection?.effectiveType?.endsWith("2g")) { clear(); return; }
      if (picture) return;
      const frame = document.createElement("picture"); picture = frame;
      const base = "/visuals/films/" + theme + "-loop-v1";
      const preferred = document.createElement("source"); preferred.type = "image/avif"; preferred.srcset = base + ".avif";
      const next = new Image();
      next.alt = ""; next.draggable = false; next.decoding = "async"; next.fetchPriority = "low";
      next.className = "living-photo-render";
      next.onerror = () => { preferred.remove(); };
      next.onload = async () => {
        try { await next.decode(); } catch { preferred.remove(); return; }
        if (picture === frame) next.dataset.live = theme;
      };
      frame.append(preferred, next);
      next.src = base + ".webp"; surface!.append(frame);
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    observer.observe(surface.parentElement ?? surface);
    reduced.addEventListener("change", sync);
    connection?.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect(); reduced.removeEventListener("change", sync);
      connection?.removeEventListener("change", sync); document.removeEventListener("visibilitychange", sync); clear();
    };
  }, [theme, paused]);
  return <span ref={host} aria-hidden="true" className="motion-print" />;
}

function DesktopFilm({ theme, paused = false, immersive = false }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || paused) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    let visible = false;
    let generation = 0;
    const posterOnly = () => reduced.matches || connection?.saveData || connection?.effectiveType?.endsWith("2g");
    const allowed = () => visible && !document.hidden && !posterOnly();
    const hide = () => video.removeAttribute("data-live");
    function sync() {
      if (!video) return;
      if (!allowed()) {
        video.pause();
        if (posterOnly() && video.hasAttribute("src")) {
          generation++;
          hide();
          video.removeAttribute("src");
          video.load();
        }
        return;
      }
      // Pick once per playback. A connection change can be caused by the download itself.
      if (!video.hasAttribute("src")) {
        const constrained = connection?.effectiveType === "3g" || (connection?.downlink ?? Infinity) <= 3.5;
        const pixels = Math.min(video.clientWidth, video.clientHeight * 16 / 9) * devicePixelRatio;
        const autoplay = "-motion-1080-v2";
        const suffix = (!immersive || constrained) ? autoplay : pixels > 1920 ? "-uhd" : "";
        video.src = `/visuals/films/${theme}${suffix}.mp4`;
        generation++;
      }
      const request = generation;
      video.muted = true;
      void video.play().catch(() => { if (generation === request && video.paused) hide(); });
    }
    let frame: number | undefined;
    const reveal = () => {
      const request = generation;
      const show = () => { if (request === generation && allowed() && !video.paused && video.readyState >= 2) video.dataset.live = theme; };
      if (video.requestVideoFrameCallback) {
        if (frame !== undefined) video.cancelVideoFrameCallback(frame);
        frame = video.requestVideoFrameCallback(show);
      } else show();
    };
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    // The video itself is display:none during reduced motion. Observe the stable photo surface.
    intersection.observe(video.parentElement ?? video);
    video.addEventListener("playing", reveal);
    video.addEventListener("error", hide);
    reduced.addEventListener("change", sync);
    connection?.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      generation++;
      if (frame !== undefined) video.cancelVideoFrameCallback(frame);
      intersection.disconnect();
      video.removeEventListener("playing", reveal);
      video.removeEventListener("error", hide);
      reduced.removeEventListener("change", sync);
      connection?.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      video.pause();
      hide();
      // Abort any remaining byte ranges on navigation or when opening the viewer.
      if (video.hasAttribute("src")) {
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [theme, paused, immersive]);
  return <video key={theme} ref={ref} className="living-photo-render" aria-hidden="true"
    muted playsInline loop disablePictureInPicture preload="none" />;
}
