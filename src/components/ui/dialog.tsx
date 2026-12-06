import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Dialog({ open, onClose, title, description, children, className, footer }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; className?: string; footer?: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-[2px]" style={{ animation: "overlay-in 180ms var(--ease-out)" }} onClick={onClose} />
      <div className={cn("relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-card shadow-2xl sm:max-w-xl sm:rounded-2xl", className)}
        style={{ animation: "dialog-in 220ms var(--ease-out)" }}>
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div><h2 className="text-lg font-semibold leading-tight">{title}</h2>{description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 -mt-1 rounded-lg p-2 text-muted-foreground hover:bg-secondary"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t px-5 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}
