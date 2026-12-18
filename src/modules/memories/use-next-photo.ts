import { useEffect, useRef, useState } from 'react';
import { whenQuiet } from '@/lib/idle-transfer';

// Store just the next display-size image for this open viewer. Nothing is persisted or shared across views.
export function useNextPhoto(source: string | null, settled: boolean) {
  const slot = useRef<{source: string; blob: string} | null>(null);
  const [shown, setShown] = useState<{source: string; blob: string} | null>(null);
  useEffect(() => () => { if (shown) URL.revokeObjectURL(shown.blob); }, [shown]);
  useEffect(() => {
    if (!source || !settled) return;
    const url = new URL(source, location.href);
    if (url.origin !== location.origin || url.searchParams.get('variant') !== 'display') return;
    const cancel = whenQuiet(async signal => {
      const response = await fetch(url, {signal, credentials:'same-origin', priority:'low', redirect:'error'});
      const limit = 1024 * 1024;
      const type = response.headers.get('content-type')?.split(';')[0];
      const size = Number(response.headers.get('content-length'));
      if (!response.ok || !type || !['image/webp','image/jpeg','image/png','image/avif'].includes(type) || !size || size > limit) {
        await response.body?.cancel(); return;
      }
      const blob = await response.blob();
      if (signal.aborted || !blob.size || blob.size > limit) return;
      slot.current = {source, blob:URL.createObjectURL(blob)};
    });
    return () => { cancel(); if (slot.current) URL.revokeObjectURL(slot.current.blob); slot.current = null; };
  }, [source,settled]);
  function select(target: string) {
    if (slot.current?.source === target) { setShown(slot.current); slot.current = null; }
    else setShown(null);
  }
  return {shown, select};
}
