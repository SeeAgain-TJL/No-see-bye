"use client";

import { useEffect, useRef } from "react";
import type { ThemeName } from "@/lib/themes";

type Connection = EventTarget & { saveData?: boolean; downlink?: number; effectiveType?: string };

export function LivingPhoto({ theme, paused = false, immersive = false }: { theme: ThemeName; paused?: boolean; immersive?: boolean }) {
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
        const autoplay = matchMedia("(max-width: 640px)").matches ? "-motion-720-v2" : "-motion-1080-v2";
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
