import { supabase } from "@/integrations/supabase/client";

export type Bucket = "child-photos" | "exco-documents" | "finance-docs" | "academy-media";
const ALLOWED = /^(image\/(jpeg|png|webp|gif)|application\/pdf|application\/(msword|vnd\.openxmlformats-officedocument\.[\w.]+|vnd\.ms-excel)|text\/plain)$/;

export const safeName = (n: string) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-80);

export async function uploadFile(bucket: Bucket, folder: string, file: File, maxMb = 10): Promise<string> {
  if (file.size > maxMb * 1024 * 1024) throw new Error(`File is too large (max ${maxMb} MB)`);
  if (!ALLOWED.test(file.type)) throw new Error("File type not allowed. Use images, PDF, Word, Excel or text files.");
  const path = `${folder}/${Date.now()}_${safeName(file.name)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function signedUrl(bucket: Bucket, path: string, seconds = 3600) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds);
  if (error) throw error; return data.signedUrl;
}
export async function openFile(bucket: Bucket, path: string) { window.open(await signedUrl(bucket, path, 300), "_blank", "noopener"); }
export async function downloadFile(bucket: Bucket, path: string, name?: string) {
  const { data, error } = await supabase.storage.from(bucket).download(path); if (error) throw error;
  const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name ?? path.split("/").pop() ?? "file"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export async function removeFile(bucket: Bucket, path: string) { const { error } = await supabase.storage.from(bucket).remove([path]); if (error) throw error; }
