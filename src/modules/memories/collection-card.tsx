"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DecodedImage } from "@/components/decoded-image";
import { dateText } from "@/lib/client";
import type { GalleryPhoto } from "@/lib/photo-gallery";
import { PrintFace } from "./print-face";
import { previewUrl } from "./media";
import { memoryHref } from "./public-entry";

/** One print mount for the home and journal galleries. Only the matte is blurred. */
export function CollectionCard({ photo, index, onOpen, journal, publicScope = false, actions, priority = false, onSettled }: {
  photo: GalleryPhoto; index: number; onOpen: () => void; journal?: "public" | "mine"; publicScope?: boolean; actions?: ReactNode; priority?: boolean; onSettled?: () => void;
}) {
  const { memory, asset } = photo;
  const image = previewUrl(asset);
  const date = dateText(memory.happenedAt, { year: "numeric", month: "long", day: "numeric" });
  const [measured, setMeasured] = useState(0);
  // Native lazy loading can start an entire gallery several screens ahead.
  // Gate the print and its matte together, keeping the card's dimensions and controls.
  const card = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = card.current;
    if (priority || near || !element) return;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setNear(true), 0);
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setNear(true);
    }, { rootMargin: "80px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, priority]);
  const load = priority || near;
  const known = asset.width && asset.height ? asset.width / asset.height : 0;
  const caption = <><time dateTime={memory.happenedAt}>{date}{journal === "public" && ` · ${memory.user.displayName || memory.user.username}`}{journal === "mine" && ` · ${memory.visibility === "public" ? "公开" : "私密"}`}{journal && memory.assets.length > 1 && ` · ${memory.assets.length} 项影像`}</time>{(memory.title || (journal && memory.content)) && <h3>{memory.title || memory.content}</h3>}</>;
  return <article ref={card} className="projection-contact-card" style={{ "--print-ratio": measured || known || 4 / 3 } as CSSProperties}>
    <div className="projection-contact-photo">
      <Link prefetch={false} href={memoryHref(memory.id, publicScope)} className="print-detail-link" aria-label={'阅读日常：' + (memory.title || date)}>
        <span className="contact-backdrop" aria-hidden="true">{load && <DecodedImage src={image} alt="" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} />}</span>
        <div className="projection-contact-caption">{caption}</div>
      </Link>
      <PrintFace className="contact-print" label={`查看第 ${index + 1} 张照片，${memory.title || date}`} onOpen={onOpen}>
        {load && <DecodedImage src={image} alt={memory.title || "日常照片"} width={asset.width || undefined} height={asset.height || undefined} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} onReady={onSettled} onFailure={onSettled} onDimensions={known ? undefined : size => setMeasured(size.width / Math.max(1, size.height))} />}
      </PrintFace>
    </div>
    {actions}
  </article>;
}
