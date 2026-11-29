import type { ReactNode } from "react";

/** The zoom target is exactly the visible print; overlays are sibling controls. */
export function PrintFace({ className, label, onOpen, children, badge }: {
  className: string; label: string; onOpen: () => void; children: ReactNode; badge?: ReactNode;
}) {
  return <span className={className}>
    <button type="button" className="print-open" aria-haspopup="dialog" aria-label={label} onClick={onOpen}>{children}</button>
    {badge}
  </span>;
}
