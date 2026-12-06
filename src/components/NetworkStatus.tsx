import * as React from "react";
import { WifiOff, CloudUpload, AlertTriangle, RefreshCw, X } from "lucide-react";
import { listQueue, syncQueue, dismissItem, retryItem, type QueueItem } from "@/lib/offlineQueue";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function useOnline() {
  const [on, setOn] = React.useState(navigator.onLine);
  React.useEffect(() => { const u = () => setOn(true), d = () => setOn(false); window.addEventListener("online", u); window.addEventListener("offline", d); return () => { window.removeEventListener("online", u); window.removeEventListener("offline", d); }; }, []);
  return on;
}

/** Offline indicator + pending-sync tray. Mounted once in the app layout. */
export function NetworkStatus() {
  const online = useOnline(); const { toast } = useToast();
  const [items, setItems] = React.useState<QueueItem[]>([]); const [open, setOpen] = React.useState(false);
  const refresh = React.useCallback(async () => setItems(await listQueue()), []);
  React.useEffect(() => { refresh(); window.addEventListener("feat-queue-changed", refresh); return () => window.removeEventListener("feat-queue-changed", refresh); }, [refresh]);
  const sync = React.useCallback(async (silent = false) => {
    const r = await syncQueue();
    if (!silent || r.synced) { if (r.synced) toast(`${r.synced} offline submission(s) synced`); if (r.failed) toast(`${r.failed} submission(s) need attention`, "error"); }
  }, [toast]);
  React.useEffect(() => { if (online) sync(true); }, [online, sync]);
  React.useEffect(() => { const t = setInterval(() => { if (navigator.onLine) sync(true); }, 60_000); return () => clearInterval(t); }, [sync]);

  const pending = items.filter((i) => i.status === "pending").length, failed = items.filter((i) => i.status === "failed");
  if (online && !items.length) return null;
  return (
    <div className="no-print">
      <button onClick={() => setOpen((o) => !o)} className={`flex w-full items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold ${!online ? "bg-warning text-white" : failed.length ? "bg-destructive text-white" : "bg-accent text-accent-foreground"}`}>
        {!online ? <WifiOff className="h-3.5 w-3.5" /> : failed.length ? <AlertTriangle className="h-3.5 w-3.5" /> : <CloudUpload className="h-3.5 w-3.5" />}
        {!online ? "You're offline — attendance is saved on this device and will sync automatically." : failed.length ? `${failed.length} submission(s) were rejected — tap to review` : `${pending} submission(s) waiting to sync`}
        {items.length > 0 && <span className="underline">{open ? "Hide" : "Details"}</span>}
      </button>
      {open && (
        <div className="space-y-2 border-b bg-card p-3">
          {items.map((i) => (
            <div key={i.id} className="flex items-start justify-between gap-3 rounded-lg bg-secondary/60 p-3 text-sm">
              <div className="min-w-0"><p className="font-semibold">{i.label}</p>
                <p className="text-xs text-muted-foreground">Saved {new Date(i.createdAt).toLocaleString("en-GB")} · {i.status === "pending" ? "waiting to sync" : "rejected"}</p>
                {i.error && <p className="mt-1 text-xs font-medium text-destructive">{i.error}</p>}</div>
              <div className="flex shrink-0 gap-1">
                {i.status === "failed" && <Button size="sm" variant="outline" onClick={() => retryItem(i.id).then(() => sync())}><RefreshCw className="h-3.5 w-3.5" />Retry</Button>}
                {i.status === "failed" && <Button size="sm" variant="ghost" aria-label="Dismiss" onClick={() => confirm("Discard this submission? Its data will be lost.") && dismissItem(i.id)}><X className="h-3.5 w-3.5" /></Button>}
              </div>
            </div>))}
          {online && pending > 0 && <Button size="sm" onClick={() => sync()}><RefreshCw className="h-3.5 w-3.5" />Sync now</Button>}
        </div>)}
    </div>
  );
}
