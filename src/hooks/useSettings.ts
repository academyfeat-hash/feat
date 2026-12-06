import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_TZ, todayStr } from "@/lib/utils";

export function useSettings() {
  const q = useQuery({
    queryKey: ["settings"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("academy_settings").select("key,value");
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r) => [r.key, r.value as unknown])) as Record<string, unknown>;
    },
  });
  const s = q.data ?? {};
  const tz = (s.timezone as string) || DEFAULT_TZ;
  return { settings: s, tz, today: () => todayStr(tz), editWindowDays: Number(s.edit_window_days ?? 2), isLoading: q.isLoading };
}
