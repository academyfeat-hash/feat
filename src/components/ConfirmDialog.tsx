import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = "Confirm", destructive, askReason, reasonLabel = "Reason" }: {
  open: boolean; onClose: () => void; onConfirm: (reason: string) => Promise<void> | void; title: string; message?: string;
  confirmLabel?: string; destructive?: boolean; askReason?: boolean; reasonLabel?: string;
}) {
  const [busy, setBusy] = React.useState(false); const [reason, setReason] = React.useState("");
  React.useEffect(() => { if (open) setReason(""); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={title} description={message} className="sm:max-w-md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant={destructive ? "destructive" : "default"} loading={busy} disabled={askReason && !reason.trim()}
          onClick={async () => { setBusy(true); try { await onConfirm(reason.trim()); onClose(); } finally { setBusy(false); } }}>{confirmLabel}</Button></>}>
      {askReason && <div className="space-y-1.5"><label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{reasonLabel} *</label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required for the audit trail" /></div>}
    </Dialog>
  );
}
