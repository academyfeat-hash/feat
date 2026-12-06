import { useQuery } from "@tanstack/react-query";
import { signedUrl, type Bucket } from "@/lib/storage";
import { Avatar } from "@/components/ui/misc";

export function useSignedUrl(bucket: Bucket, path?: string | null) {
  return useQuery({ queryKey: ["signed", bucket, path], enabled: !!path, staleTime: 50 * 60_000, queryFn: () => signedUrl(bucket, path!, 3600) });
}
export function SignedAvatar({ bucket = "child-photos", path, name, size = 40, className }: { bucket?: Bucket; path?: string | null; name?: string | null; size?: number; className?: string }) {
  const { data } = useSignedUrl(bucket, path);
  return <Avatar name={name} src={data} size={size} className={className} />;
}
export function SignedImg({ bucket, path, alt, className }: { bucket: Bucket; path: string; alt?: string; className?: string }) {
  const { data } = useSignedUrl(bucket, path);
  return data ? <img src={data} alt={alt ?? ""} className={className} loading="lazy" /> : <div className={className + " animate-pulse bg-muted"} />;
}
