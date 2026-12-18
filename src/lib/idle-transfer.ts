// Page-local only. Network Information and CPU idle are hints, never a claim about ECS bandwidth.
let foreground = 0;
const listeners = new Set<() => void>();
export function foregroundTransfer() {
  foreground++;
  for (const changed of listeners) changed();
  let finished = false;
  return () => {
    if (finished) return;
    finished = true; foreground--;
    for (const changed of listeners) changed();
  };
}
type Connection = EventTarget & { saveData?: boolean; effectiveType?: string };
export function whenQuiet(work: (signal: AbortSignal) => Promise<void> | void, delay = 1000) {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  let timer: number | undefined, idle: number | undefined, active: AbortController | undefined;
  let done = false, stopped = false, attempts = 0;
  const allowed = () => !stopped && !done && !document.hidden && navigator.onLine !== false &&
    !foreground && !connection?.saveData && !connection?.effectiveType?.endsWith('2g');
  function reset() {
    clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    active?.abort(); active = undefined;
    if (!allowed() || attempts >= 3) return;
    timer = window.setTimeout(() => {
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(start);
      else start();
    }, delay);
  }
  function start() {
    if (!allowed() || active) return;
    const controller = new AbortController(); active = controller; attempts++;
    void Promise.resolve().then(() => { if (!controller.signal.aborted) return work(controller.signal); })
      .catch(() => { /* Speculation must never surface as a user action error. */ })
      .finally(() => { if (active === controller) { active = undefined; done = true; } });
  }
  const events = ['pointerdown','keydown','wheel','touchmove','visibilitychange'] as const;
  for (const event of events) document.addEventListener(event, reset, { passive:true, capture:true });
  connection?.addEventListener('change', reset);
  window.addEventListener('offline',reset); window.addEventListener('online',reset);
  listeners.add(reset); reset();
  return () => {
    stopped = true; reset(); listeners.delete(reset);
    for (const event of events) document.removeEventListener(event,reset,true);
    connection?.removeEventListener('change',reset);
    window.removeEventListener('offline',reset); window.removeEventListener('online',reset);
  };
}
