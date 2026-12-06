// Safe offline handling for attendance submissions.
// Rules: a submission is NEVER dropped silently. It stays in IndexedDB until the server confirms it.
// - network failure  -> stays "pending", retried automatically when connectivity returns
// - server rejection -> marked "failed" with the reason, kept visible until a human dismisses it
// Server RPCs are idempotent (upsert per child+session / child+prayer+date) so retries can't duplicate.
import { createStore, get, set, del, entries } from "idb-keyval";
import { supabase } from "@/integrations/supabase/client";
import { isNetworkError, errMsg } from "@/lib/utils";

const store = createStore("feat-offline", "queue");
export type QueueKind = "attendance" | "prayer";
export interface QueueItem { id: string; kind: QueueKind; args: Record<string, unknown>; label: string; createdAt: string; status: "pending" | "failed"; error?: string }
const FN: Record<QueueKind, string> = { attendance: "submit_attendance", prayer: "submit_prayer_attendance" };
const notify = () => window.dispatchEvent(new Event("feat-queue-changed"));

export async function listQueue(): Promise<QueueItem[]> {
  const all = await entries<string, QueueItem>(store);
  return all.map(([, v]) => v).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
async function enqueue(kind: QueueKind, args: Record<string, unknown>, label: string) {
  const item: QueueItem = { id: crypto.randomUUID(), kind, args, label, createdAt: new Date().toISOString(), status: "pending" };
  await set(item.id, item, store); notify(); return item;
}
export async function dismissItem(id: string) { await del(id, store); notify(); }
export async function retryItem(id: string) { const it = await get<QueueItem>(id, store); if (it) { await set(id, { ...it, status: "pending", error: undefined }, store); notify(); } }

export type SubmitResult = { queued: true } | { queued: false; saved: number; rejected: { child_id: string; error: string }[] };

export async function submitWithQueue(kind: QueueKind, args: Record<string, unknown>, label: string): Promise<SubmitResult> {
  if (!navigator.onLine) { await enqueue(kind, args, label); return { queued: true }; }
  const { data, error } = await supabase.rpc(FN[kind], args);
  if (error) {
    if (isNetworkError(error)) { await enqueue(kind, args, label); return { queued: true }; }
    throw new Error(errMsg(error));
  }
  const d = data as { saved: number; rejected: { child_id: string; error: string }[] };
  return { queued: false, saved: d.saved, rejected: d.rejected ?? [] };
}

let syncing = false;
export async function syncQueue(): Promise<{ synced: number; failed: number }> {
  if (syncing || !navigator.onLine) return { synced: 0, failed: 0 };
  syncing = true; let synced = 0, failed = 0;
  try {
    const items = (await listQueue()).filter((i) => i.status === "pending");
    for (const it of items) {
      const { data, error } = await supabase.rpc(FN[it.kind], it.args);
      if (error) {
        if (isNetworkError(error)) break;                     // still offline — keep everything
        await set(it.id, { ...it, status: "failed", error: errMsg(error) }, store); failed++; continue;
      }
      const rej = (data as { rejected?: { error: string }[] })?.rejected ?? [];
      if (rej.length) { await set(it.id, { ...it, status: "failed", error: `${rej.length} record(s) rejected: ${rej[0].error}` }, store); failed++; }
      else { await del(it.id, store); synced++; }
    }
  } finally { syncing = false; notify(); }
  return { synced, failed };
}
