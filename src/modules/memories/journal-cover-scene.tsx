"use client";

import Image from "next/image";
import { useState } from "react";
import { useActiveTheme } from "@/components/theme-provider";
import { themeNames } from "@/lib/themes";
import { LivingPhoto } from "./living-photo";
import { MediaViewer } from "./media";
import { sceneImages } from "./scene-photography";

export function JournalCoverScene() {
  const theme = useActiveTheme();
  const [open, setOpen] = useState(false);
  const index = themeNames.indexOf(theme);
  const image = sceneImages[index];
  return <>
    <button type="button" className="journal-cover-photo" aria-label="打开日常封面照片" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span className="journal-cover-film" aria-hidden="true">
        <picture>
          <source media="(max-width: 640px)" srcSet={`/visuals/films/${theme}-mobile-v1.webp`} />
          <Image src={`/visuals/films/${theme}-cover-v1.webp`} alt="" fill unoptimized loading="eager" fetchPriority="high" />
        </picture>
        <LivingPhoto theme={theme} paused={open} />
      </span>
    </button>
    {open && <MediaViewer assets={[image]} initial={0} coverTheme={theme} close={() => setOpen(false)} />}
  </>;
}
