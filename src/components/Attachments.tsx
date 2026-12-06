import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Image as ImageIcon, Trash2, Upload, Paperclip } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { SignedImg } from "@/components/SignedImage";
import { uploadFile, openFile, removeFile, type Bucket } from "@/lib/storage";
import { errMsg } from "@/lib/utils";

const BUCKET: Record<string, Bucket> = { media: "academy-media", finance: "finance-docs", exco: "exco-documents" };

/** Photos & supporting documents for any entity (activity, tournament, expense, sponsor, ...). */
export function Attachments({ scope, entityType, entityId, canUpload = true, canDelete = false, kinds = ["photo", "document"], title = "Photos & documents" }: {
  scope: "media" | "finance" | "exco"; entityType: string; entityId: string; canUpload?: boolean; canDelete?: boolean; kinds?: ("photo" | "document")[]; title?: string;
}) {
  const { user } = useAuth(); const { toast } = useToast(); const qc = useQueryClient(); const bucket = BUCKET[scope];
  const [busy, setBusy] = React.useState(false);
  const key = ["attachments", entityType, entityId];
  const { data } = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await supabase.from("attachments").select("*").eq("entity_type", entityType).eq("entity_id", entityId).order("created_at", { ascending: false });
    if (error) throw error; return data;
  } });

  async function onPick(e: React.ChangeEvent<HTMLInputElement>, kind: "photo" | "document") {
    const files = Array.from(e.target.files ?? []); e.target.value = ""; if (!files.length) return; setBusy(true);
    try {
      for (const f of files) {
        const path = await uploadFile(bucket, `${entityType}/${entityId}`, f, 15);
        const { error } = await supabase.from("attachments").insert({ scope, entity_type: entityType, entity_id: entityId, kind: f.type.startsWith("image/") ? "photo" : kind, file_path: path, file_name: f.name, uploaded_by: user!.id });
        if (error) { await removeFile(bucket, path).catch(() => {}); throw error; }
      }
      qc.invalidateQueries({ queryKey: key }); toast("Uploaded");
    } catch (err) { toast(errMsg(err), "error"); } finally { setBusy(false); }
  }
  async function del(a: { id: string; file_path: string }) {
    if (!confirm("Remove this file?")) return;
    try { const { error } = await supabase.from("attachments").delete().eq("id", a.id); if (error) throw error; await removeFile(bucket, a.file_path).catch(() => {}); qc.invalidateQueries({ queryKey: key }); }
    catch (err) { toast(errMsg(err), "error"); }
  }
  const photos = (data ?? []).filter((a) => a.kind === "photo"); const docs = (data ?? []).filter((a) => a.kind === "document");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold"><Paperclip className="h-4 w-4" />{title}</h4>
        {canUpload && <div className="flex gap-2">
          {kinds.includes("photo") && <label className="press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-secondary px-3 text-xs font-semibold hover:bg-navy-100"><ImageIcon className="h-3.5 w-3.5" />Photo<input hidden multiple type="file" accept="image/*" onChange={(e) => onPick(e, "photo")} /></label>}
          {kinds.includes("document") && <label className="press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-secondary px-3 text-xs font-semibold hover:bg-navy-100"><Upload className="h-3.5 w-3.5" />Document<input hidden multiple type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,image/*" onChange={(e) => onPick(e, "document")} /></label>}
          {busy && <span className="self-center text-xs text-muted-foreground">Uploading…</span>}
        </div>}
      </div>
      {photos.length > 0 && <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{photos.map((a) => (
        <div key={a.id} className="group relative aspect-square overflow-hidden rounded-lg bg-muted">
          <button className="h-full w-full" onClick={() => openFile(bucket, a.file_path)}><SignedImg bucket={bucket} path={a.file_path} className="h-full w-full object-cover" /></button>
          {canDelete && <button onClick={() => del(a)} aria-label="Delete" className="absolute right-1 top-1 rounded-md bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>}
        </div>))}</div>}
      {docs.length > 0 && <ul className="space-y-1.5">{docs.map((a) => (
        <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-sm">
          <button className="flex min-w-0 items-center gap-2 text-left hover:underline" onClick={() => openFile(bucket, a.file_path)}><FileText className="h-4 w-4 shrink-0 text-navy-500" /><span className="truncate">{a.file_name}</span></button>
          {canDelete && <Button variant="ghost" size="sm" onClick={() => del(a)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>}
        </li>))}</ul>}
      {!photos.length && !docs.length && <p className="text-sm text-muted-foreground">No files attached.</p>}
    </div>
  );
}
