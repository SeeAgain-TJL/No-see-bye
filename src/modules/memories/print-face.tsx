import type { ReactNode } from "react";

/** The zoom target is exactly the visible print; entry controls belong to the card. */
export function PrintFace({ className, label, onOpen, children }: {
  className: string; label: string; onOpen: () => void; children: ReactNode;
}) {
  return <span className={className}>
    <button type="button" className="print-open" aria-haspopup="dialog" aria-label={label} onClick={onOpen}>{children}</button>
  </span>;
}
