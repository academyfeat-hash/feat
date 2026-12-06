import * as React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, LogOut, Menu, X, MoreHorizontal } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { navFor } from "@/lib/nav";
import { cn, fmtDateTime } from "@/lib/utils";
import { ROLE_LABELS } from "@/types";
import { Avatar } from "@/components/ui/misc";
import { NetworkStatus } from "@/components/NetworkStatus";

function Logo({ light = true }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/icons/logo.png" alt="" className="h-10 w-auto rounded-md bg-white p-0.5" />
      <div className="leading-none"><p className={cn("font-display text-xl font-bold tracking-wide", light ? "text-white" : "text-primary")}>FEAT</p>
        <p className={cn("text-[10px] font-semibold uppercase tracking-[0.18em]", light ? "text-white/60" : "text-muted-foreground")}>Sports Academy</p></div>
    </div>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { roles } = useAuth(); const items = navFor(roles);
  const groups = Array.from(new Set(items.map((i) => i.group)));
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{g}</p>
          {items.filter((i) => i.group === g).map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === "/"} onClick={onNavigate}
              className={({ isActive }) => cn("press mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium", isActive ? "bg-white/12 text-white shadow-[inset_3px_0_0_hsl(var(--accent))]" : "text-white/70 hover:bg-white/8 hover:text-white")}>
              <i.icon className="h-[18px] w-[18px] shrink-0" />{i.label}
            </NavLink>))}
        </div>))}
    </nav>
  );
}

function NotificationBell() {
  const { user } = useAuth(); const qc = useQueryClient(); const nav = useNavigate(); const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const { data } = useQuery({ queryKey: ["notifications"], enabled: !!user, refetchInterval: 60_000, queryFn: async () => {
    const { data, error } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(12); if (error) throw error; return data;
  } });
  React.useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  const unread = (data ?? []).filter((n) => !n.is_read).length;
  async function markAll() { await supabase.from("notifications").update({ is_read: true }).eq("is_read", false); qc.invalidateQueries({ queryKey: ["notifications"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); }
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="press relative rounded-lg p-2.5 hover:bg-secondary">
        <Bell className="h-5 w-5" />{unread > 0 && <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[min(92vw,22rem)] origin-top-right rounded-xl bg-card shadow-2xl ring-1 ring-black/5" style={{ animation: "dialog-in 160ms var(--ease-out)" }}>
          <div className="flex items-center justify-between border-b px-4 py-3"><p className="font-semibold">Notifications</p>{unread > 0 && <button onClick={markAll} className="text-xs font-semibold text-navy-500 hover:underline">Mark all read</button>}</div>
          <div className="max-h-96 overflow-y-auto">
            {!data?.length && <p className="p-6 text-center text-sm text-muted-foreground">You're all caught up.</p>}
            {data?.map((n) => (
              <button key={n.id} onClick={async () => { setOpen(false); if (!n.is_read) { await supabase.from("notifications").update({ is_read: true }).eq("id", n.id); qc.invalidateQueries({ queryKey: ["notifications"] }); } nav(n.link ?? "/announcements"); }}
                className={cn("block w-full border-b px-4 py-3 text-left last:border-0 hover:bg-secondary/60", !n.is_read && "bg-navy-50")}>
                <div className="flex items-start gap-2">{!n.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />}<div className="min-w-0"><p className="truncate text-sm font-semibold">{n.title}</p><p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p><p className="mt-1 text-[11px] text-muted-foreground/70">{fmtDateTime(n.created_at)}</p></div></div>
              </button>))}
          </div>
        </div>)}
    </div>
  );
}

export function AppLayout() {
  const { profile, roles, signOut } = useAuth(); const loc = useLocation();
  const [drawer, setDrawer] = React.useState(false);
  React.useEffect(() => setDrawer(false), [loc.pathname]);
  const items = navFor(roles); const bottom = items.filter((i) => i.mobile).slice(0, 4);
  const primaryRole = roles.length ? ROLE_LABELS[(["super_admin", "academy_admin", "finance_officer", "exco_member", "coach", "imam", "parent"] as const).find((r) => roles.includes(r))!] : "";
  return (
    <div className="flex min-h-dvh">
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-navy-900 md:flex">
        <div className="px-5 py-5"><Logo /></div><SidebarNav />
        <div className="border-t border-white/10 p-3">
          <button onClick={signOut} className="press flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/70 hover:bg-white/8 hover:text-white"><LogOut className="h-[18px] w-[18px]" />Sign out</button>
        </div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-navy-950/60" style={{ animation: "overlay-in 180ms var(--ease-out)" }} onClick={() => setDrawer(false)} />
          <div className="relative flex h-full w-72 max-w-[85vw] flex-col bg-navy-900" style={{ animation: "sheet-in 240ms var(--ease-out)" }}>
            <div className="flex items-center justify-between px-5 py-5"><Logo /><button onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded-lg p-2 text-white/70"><X className="h-5 w-5" /></button></div>
            <SidebarNav onNavigate={() => setDrawer(false)} />
            <div className="border-t border-white/10 p-3"><button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white/70"><LogOut className="h-[18px] w-[18px]" />Sign out</button></div>
          </div>
        </div>)}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-2 bg-card/90 px-3 backdrop-blur md:h-16 md:px-6" style={{ boxShadow: "0 1px 0 hsl(var(--border))" }}>
          <div className="flex items-center gap-2 md:hidden"><button onClick={() => setDrawer(true)} aria-label="Open menu" className="press rounded-lg p-2 hover:bg-secondary"><Menu className="h-5 w-5" /></button><Logo light={false} /></div>
          <div className="hidden md:block" />
          <div className="flex items-center gap-1">
            <NotificationBell />
            <NavLink to="/account" className="press ml-1 flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 hover:bg-secondary">
              <Avatar name={profile?.full_name} size={34} />
              <div className="hidden text-left leading-tight sm:block"><p className="max-w-40 truncate text-sm font-semibold">{profile?.full_name}</p><p className="text-[11px] text-muted-foreground">{primaryRole}</p></div>
            </NavLink>
          </div>
        </header>
        <NetworkStatus />
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 pb-28 md:px-6 md:pb-10"><Outlet /></main>
      </div>

      <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" style={{ boxShadow: "0 -1px 0 hsl(var(--border))" }} aria-label="Primary">
        {bottom.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/"} className={({ isActive }) => cn("press flex min-h-[3.75rem] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold", isActive ? "text-primary" : "text-muted-foreground")}>
            {({ isActive }) => <><span className={cn("rounded-full px-4 py-1 transition-colors duration-150", isActive && "bg-navy-100")}><i.icon className="h-5 w-5" /></span>{i.label.replace("Practice ", "").replace("Coach ", "").replace("Monthly ", "")}</>}
          </NavLink>))}
        <button onClick={() => setDrawer(true)} className="press flex min-h-[3.75rem] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-muted-foreground"><span className="px-4 py-1"><MoreHorizontal className="h-5 w-5" /></span>More</button>
      </nav>
    </div>
  );
}
