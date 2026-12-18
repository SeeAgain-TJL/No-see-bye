'use client';
import { useEffect, useRef } from 'react';
import type { ThemeName } from '@/lib/themes';
import { coverPlaceholders } from './cover-placeholders';

/** The tiny complete still travels with the page. Never expose incoming rows of pixels. */
export function CoverPoster({ theme }: { theme: ThemeName }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    let active = true;
    async function reveal() {
      if (!image) return;
      const source = image.currentSrc;
      try {
        await image.decode();
        if (active && source === image.currentSrc) image.dataset.decoded = '';
      } catch { /* Keep the inline still if the candidate fails or changes. */ }
    }
    image.addEventListener('load', reveal);
    if (image.complete && image.naturalWidth) void reveal();
    return () => { active = false; image.removeEventListener('load', reveal); };
  }, [theme]);
  return <picture key={theme} className="cover-poster" style={{backgroundImage: `url(${coverPlaceholders[theme]})`}}>
    <source media="(max-width: 640px)" srcSet={`/visuals/films/${theme}-mobile-v1.webp`} />
    <img ref={ref} src={`/visuals/films/${theme}-cover-v1.webp`} alt="" width={1280} height={720} decoding="async" fetchPriority="high" />
  </picture>;
}
