import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/integrations/supabase/client";
import type { AppRole, Profile } from "@/types";

interface AuthState {
  session: Session | null; user: User | null; profile: Profile | null; roles: AppRole[];
  coachId: string | null; parentId: string | null; loading: boolean;
  hasRole: (...r: AppRole[]) => boolean;           // super_admin implicitly satisfies every check
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>; refresh: () => Promise<void>;
}
const Ctx = React.createContext<AuthState | null>(null);
export const useAuth = () => { const c = React.useContext(Ctx); if (!c) throw new Error("useAuth outside provider"); return c; };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [roles, setRoles] = React.useState<AppRole[]>([]);
  const [coachId, setCoachId] = React.useState<string | null>(null);
  const [parentId, setParentId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); setRoles([]); setCoachId(null); setParentId(null); return; }
    const uid = s.user.id;
    const [p, r, c, pa] = await Promise.all([
      supabase.from("profiles").select("id,full_name,email,phone,is_active,avatar_path").eq("id", uid).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", uid),
      supabase.from("coaches").select("id").eq("profile_id", uid).maybeSingle(),
      supabase.from("parents").select("id").eq("profile_id", uid).maybeSingle(),
    ]);
    setProfile((p.data as Profile) ?? null);
    setRoles(((r.data ?? []) as { role: AppRole }[]).map((x) => x.role));
    setCoachId(c.data?.id ?? null); setParentId(pa.data?.id ?? null);
  }, []);

  React.useEffect(() => {
    if (!isConfigured) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => { if (!alive) return; setSession(data.session); await load(data.session); if (alive) setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // defer to avoid deadlocks inside the auth callback
      setTimeout(() => { load(s).finally(() => setLoading(false)); }, 0);
      if (event === "SIGNED_OUT") { setProfile(null); setRoles([]); }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [load]);

  const value = React.useMemo<AuthState>(() => ({
    session, user: session?.user ?? null, profile, roles, coachId, parentId, loading,
    hasRole: (...r) => roles.includes("super_admin") || r.some((x) => roles.includes(x)),
    signIn: async (email, password) => { const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error; },
    signOut: async () => { await supabase.auth.signOut(); },
    refresh: async () => { await load(session); },
  }), [session, profile, roles, coachId, parentId, loading, load]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
