import * as React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Users, UserCheck, Dumbbell, CalendarClock, ClipboardCheck, Timer, MoonStar, Wallet, AlertCircle, Trophy, CalendarHeart, Landmark, Plus, Megaphone, Receipt, ChevronRight, Target, Baby, Percent } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, StatCard, Skeleton, StatusBadge, Badge } from "@/components/ui/misc";
import { PunchCard } from "@/pages/attendance/PunchPage";
import { SignedAvatar } from "@/components/SignedImage";
import { fmtDate, fmtMVR, pct, fmtMonth } from "@/lib/utils";

const C = { present: "#1f8a5b", late: "#e8a317", absent: "#d64545", excused: "#5b8bd0", navy: "#0B2545", amber: "#F5A524" };
type Stats = Record<string, number>;

function useStats() {
  return useQuery({ queryKey: ["dashboard", "stats"], refetchInterval: 60_000, queryFn: async () => {
    const { data, error } = await supabase.rpc("get_dashboard_stats"); if (error) throw error; return data as Stats;
  } });
}
function useUpcoming() {
  const { today } = useSettings();
  return useQuery({ queryKey: ["dashboard", "upcoming", today()], queryFn: async () => {
    const t = today();
    const [tn, ac, ex] = await Promise.all([
      supabase.from("tournaments").select("id,name,start_date,venue,status").gte("start_date", t).neq("status", "cancelled").order("start_date").limit(4),
      supabase.from("activities").select("id,title,activity_date,location").gte("activity_date", t).eq("is_archived", false).order("activity_date").limit(4),
      supabase.from("exco_meetings").select("id,title,meeting_date,location").gte("meeting_date", t).order("meeting_date").limit(4),
    ]);
    return { tournaments: tn.data ?? [], activities: ac.data ?? [], meetings: ex.data ?? [] };
  } });
}
function useAnnouncements(limit = 4) {
  return useQuery({ queryKey: ["dashboard", "announcements", limit], queryFn: async () => (await supabase.from("announcements").select("id,title,body,category,created_at").order("created_at", { ascending: false }).limit(limit)).data ?? [] });
}

function AnnouncementsCard() {
  const { data } = useAnnouncements();
  return (
    <Card><CardHeader><CardTitle>Recent announcements</CardTitle><Link to="/announcements" className="text-xs font-semibold text-navy-500 hover:underline">View all</Link></CardHeader>
      <CardContent className="space-y-3 pt-3">
        {!data?.length ? <p className="py-4 text-center text-sm text-muted-foreground">No announcements yet.</p> : data.map((a) => (
          <div key={a.id} className="rounded-lg bg-secondary/60 p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">{a.title}</p><span className="text-[11px] text-muted-foreground">{fmtDate(a.created_at, "dd MMM")}</span></div><p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{a.body}</p></div>))}
      </CardContent></Card>
  );
}

function UpcomingCard({ meetings = false }: { meetings?: boolean }) {
  const { data } = useUpcoming();
  const rows = [
    ...(data?.tournaments ?? []).map((t) => ({ k: "t" + t.id, icon: Trophy, title: t.name, date: t.start_date, sub: t.venue ?? "Tournament", to: `/tournaments/${t.id}` })),
    ...(data?.activities ?? []).map((a) => ({ k: "a" + a.id, icon: CalendarHeart, title: a.title, date: a.activity_date, sub: a.location ?? "Activity", to: `/activities` })),
    ...(meetings ? (data?.meetings ?? []).map((m) => ({ k: "m" + m.id, icon: Landmark, title: m.title, date: m.meeting_date, sub: m.location ?? "EXCO meeting", to: `/exco` })) : []),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  return (
    <Card><CardHeader><CardTitle>Upcoming events</CardTitle></CardHeader>
      <CardContent className="pt-3">{!rows.length ? <p className="py-4 text-center text-sm text-muted-foreground">Nothing scheduled.</p> :
        <ul className="divide-y">{rows.map((r) => (
          <li key={r.k}><Link to={r.to} className="press flex items-center gap-3 py-2.5"><div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-navy-100 leading-none text-navy-700"><span className="text-[10px] font-bold uppercase">{fmtDate(r.date, "MMM")}</span><span className="tnum text-base font-bold">{fmtDate(r.date, "dd")}</span></div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{r.title}</p><p className="truncate text-xs text-muted-foreground">{r.sub}</p></div><r.icon className="h-4 w-4 text-muted-foreground" /></Link></li>))}</ul>}
      </CardContent></Card>
  );
}

function AttendanceChart() {
  const { data } = useQuery({ queryKey: ["dashboard", "att-trend"], queryFn: async () => { const { data, error } = await supabase.rpc("get_attendance_trend", { p_days: 14 }); if (error) throw error; return (data ?? []).map((d: { day: string; present: number; late: number; absent: number; excused: number }) => ({ ...d, label: fmtDate(d.day, "dd MMM") })); } });
  return (
    <Card className="lg:col-span-2"><CardHeader><CardTitle>Children attendance — last 14 days</CardTitle></CardHeader>
      <CardContent className="h-64 pt-2">{!data ? <Skeleton className="h-full" /> : data.every((d: { present: number; late: number; absent: number; excused: number }) => !(d.present + d.late + d.absent + d.excused)) ? <EmptyState title="No attendance recorded yet" hint="Attendance marked by coaches will appear here." /> :
        <ResponsiveContainer><BarChart data={data} margin={{ left: -20, right: 4 }}><CartesianGrid vertical={false} stroke="#e5eaf1" /><XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "#0B25450a" }} contentStyle={{ borderRadius: 10, border: "none", boxShadow: "0 8px 24px #0b254526" }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="present" name="Present" stackId="a" fill={C.present} /><Bar dataKey="late" name="Late" stackId="a" fill={C.late} /><Bar dataKey="excused" name="Excused" stackId="a" fill={C.excused} /><Bar dataKey="absent" name="Absent" stackId="a" fill={C.absent} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>}
      </CardContent></Card>
  );
}
function FeeChart() {
  const { data } = useQuery({ queryKey: ["dashboard", "fee-trend"], queryFn: async () => { const { data, error } = await supabase.rpc("get_fee_trend", { p_months: 6 }); if (error) throw error; return (data ?? []).map((d: { month: string; due: number; collected: number }) => ({ label: fmtDate(d.month, "MMM"), Due: Number(d.due), Collected: Number(d.collected) })); } });
  return (
    <Card><CardHeader><CardTitle>Monthly fee collection</CardTitle></CardHeader>
      <CardContent className="h-64 pt-2">{!data ? <Skeleton className="h-full" /> : <ResponsiveContainer><BarChart data={data} margin={{ left: -8, right: 4 }}><CartesianGrid vertical={false} stroke="#e5eaf1" /><XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
        <Tooltip formatter={(v: number) => fmtMVR(v)} cursor={{ fill: "#0B25450a" }} contentStyle={{ borderRadius: 10, border: "none", boxShadow: "0 8px 24px #0b254526" }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Due" fill="#c9d6ea" radius={[4, 4, 0, 0]} /><Bar dataKey="Collected" fill={C.navy} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>}
      </CardContent></Card>
  );
}
function RecentActivities() {
  const { data } = useQuery({ queryKey: ["dashboard", "recent-activities"], queryFn: async () => (await supabase.from("activities").select("id,title,activity_date,location,activity_type").eq("is_archived", false).order("activity_date", { ascending: false }).limit(5)).data ?? [] });
  return (
    <Card><CardHeader><CardTitle>Recent activities</CardTitle><Link to="/activities" className="text-xs font-semibold text-navy-500 hover:underline">All</Link></CardHeader>
      <CardContent className="pt-3">{!data?.length ? <p className="py-4 text-center text-sm text-muted-foreground">No activities recorded.</p> : <ul className="divide-y">{data.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 py-2.5 text-sm"><div className="min-w-0"><p className="truncate font-semibold">{a.title}</p><p className="truncate text-xs text-muted-foreground">{a.activity_type} · {a.location ?? "—"}</p></div><span className="shrink-0 text-xs text-muted-foreground">{fmtDate(a.activity_date, "dd MMM")}</span></li>)}</ul>}</CardContent></Card>
  );
}
function QuickActions({ items }: { items: { to: string; label: string; icon: React.ElementType }[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{items.map((i) => (
      <Link key={i.to} to={i.to} className="press surface flex items-center gap-3 p-3.5 text-sm font-semibold hover:bg-secondary/60"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/20 text-warning"><i.icon className="h-[18px] w-[18px]" /></span>{i.label}</Link>))}</div>
  );
}

// ---------------- ADMIN ----------------
function AdminDashboard() {
  const { data: s, isLoading } = useStats(); const sv = (k: string) => (isLoading ? "…" : s?.[k] ?? 0);
  const marked = (s?.att_present ?? 0) + (s?.att_late ?? 0) + (s?.att_absent ?? 0) + (s?.att_excused ?? 0);
  return (
    <div className="space-y-5">
      <QuickActions items={[{ to: "/children?new=1", label: "Register child", icon: Plus }, { to: "/attendance", label: "Mark attendance", icon: ClipboardCheck }, { to: "/fees", label: "Record payment", icon: Receipt }, { to: "/announcements?new=1", label: "Announcement", icon: Megaphone }]} />
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Registered children" value={sv("total_children")} icon={Users} to="/children" /><StatCard label="Active children" value={sv("active_children")} icon={UserCheck} tone="green" />
        <StatCard label="Coaches" value={sv("total_coaches")} icon={Dumbbell} to="/coaches" tone="blue" /><StatCard label="Today's training sessions" value={sv("todays_sessions")} icon={CalendarClock} tone="amber" />
        <StatCard label="Children present today" value={isLoading ? "…" : `${(s?.att_present ?? 0) + (s?.att_late ?? 0)}/${marked}`} hint="present + late / marked" icon={ClipboardCheck} tone="green" to="/attendance" />
        <StatCard label="Coaches punched in today" value={sv("coach_present_today")} hint={`${s?.coach_late_today ?? 0} late`} icon={Timer} to="/coaches" />
        <StatCard label="Prayer attendance today" value={isLoading ? "…" : `${s?.prayer_present_today ?? 0}/${s?.prayer_marked_today ?? 0}`} icon={MoonStar} tone="blue" to="/prayer" />
        <StatCard label="Fees collected (month)" value={isLoading ? "…" : fmtMVR(s?.fees_collected_month)} icon={Wallet} tone="green" to="/fees" />
        <StatCard label="Outstanding fees" value={isLoading ? "…" : fmtMVR(s?.fees_outstanding)} hint={`${fmtMVR(s?.fees_overdue)} overdue`} icon={AlertCircle} tone="red" to="/fees" />
        <StatCard label="Upcoming tournaments" value={sv("upcoming_tournaments")} icon={Trophy} tone="amber" to="/tournaments" /><StatCard label="Upcoming activities" value={sv("upcoming_activities")} icon={CalendarHeart} to="/activities" />
        <StatCard label="Upcoming EXCO meetings" value={sv("upcoming_exco_meetings")} icon={Landmark} tone="blue" to="/exco" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3"><AttendanceChart /><FeeChart /></div>
      <div className="grid gap-4 lg:grid-cols-3"><UpcomingCard meetings /><RecentActivities /><AnnouncementsCard /></div>
    </div>
  );
}

// ---------------- COACH ----------------
function CoachDashboard() {
  const { coachId } = useAuth(); const { today } = useSettings(); const dow = new Date(today() + "T00:00:00").getDay();
  const { data: s } = useStats();
  const { data: groups } = useQuery({ queryKey: ["dashboard", "coach-groups", coachId, dow], enabled: !!coachId, queryFn: async () => {
    const { data } = await supabase.from("training_groups").select("id,name,sport_category, training_schedules(weekday,start_time,end_time,location)").eq("coach_id", coachId!).eq("is_active", true); return data ?? [];
  } });
  const mine = (groups ?? []).map((g) => ({ ...g, todays: (g.training_schedules as { weekday: number; start_time: string; end_time: string; location: string | null }[]).filter((x) => x.weekday === dow) }));
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="lg:col-span-1"><PunchCard compact /></div>
      <div className="space-y-4 lg:col-span-2">
        <div className="grid grid-cols-2 gap-3"><StatCard label="My children" value={s?.total_children ?? "…"} icon={Users} to="/children" /><StatCard label="Present today" value={(s?.att_present ?? 0) + (s?.att_late ?? 0)} icon={ClipboardCheck} tone="green" to="/attendance" /></div>
        <Card><CardHeader><CardTitle>My training groups</CardTitle></CardHeader><CardContent className="pt-3">
          {!mine.length ? <p className="py-4 text-center text-sm text-muted-foreground">No groups assigned to you yet.</p> : <ul className="divide-y">{mine.map((g) => (
            <li key={g.id}><Link to={`/attendance?group=${g.id}`} className="press flex items-center justify-between gap-3 py-3"><div><p className="font-semibold">{g.name}</p><p className="text-xs text-muted-foreground">{g.todays.length ? `Today ${g.todays.map((t) => `${t.start_time.slice(0, 5)}–${t.end_time.slice(0, 5)}`).join(", ")}${g.todays[0].location ? " · " + g.todays[0].location : ""}` : "No session scheduled today"}</p></div><span className="flex items-center gap-1 text-sm font-semibold text-navy-500">Mark attendance<ChevronRight className="h-4 w-4" /></span></Link></li>))}</ul>}
        </CardContent></Card>
        <div className="grid gap-4 md:grid-cols-2"><UpcomingCard /><AnnouncementsCard /></div>
      </div>
    </div>
  );
}

// ---------------- IMAM ----------------
function ImamDashboard() {
  const { data: s } = useStats();
  return (
    <div className="space-y-5"><QuickActions items={[{ to: "/prayer", label: "Mark prayer attendance", icon: MoonStar }, { to: "/prayer?tab=monthly", label: "Monthly report", icon: Percent }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Active children" value={s?.active_children ?? "…"} icon={UserCheck} tone="green" /><StatCard label="Marked today" value={s?.prayer_marked_today ?? "…"} icon={MoonStar} tone="blue" /><StatCard label="Present today" value={s?.prayer_present_today ?? "…"} icon={ClipboardCheck} tone="green" /></div>
      <div className="grid gap-4 md:grid-cols-2"><UpcomingCard /><AnnouncementsCard /></div></div>
  );
}

// ---------------- FINANCE ----------------
function FinanceDashboard() {
  const { data: s } = useStats(); const { tz } = useSettings();
  const { data: tx } = useQuery({ queryKey: ["dashboard", "finance-month"], queryFn: async () => {
    const m = new Date(); const from = new Date(m.getFullYear(), m.getMonth(), 1).toISOString().slice(0, 10);
    const { data } = await supabase.from("finance_transactions").select("txn_type,amount").eq("status", "posted").gte("txn_date", from); 
    const inc = (data ?? []).filter((t) => t.txn_type === "income").reduce((a, t) => a + Number(t.amount), 0); const exp = (data ?? []).filter((t) => t.txn_type === "expense").reduce((a, t) => a + Number(t.amount), 0); return { inc, exp };
  } });
  void tz;
  return (
    <div className="space-y-5"><QuickActions items={[{ to: "/fees", label: "Record payment", icon: Receipt }, { to: "/finance?tab=expenses&new=1", label: "Add expense", icon: Plus }, { to: "/finance?tab=sponsors", label: "Sponsors", icon: Wallet }, { to: "/reports", label: "Reports", icon: Percent }]} />
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Fees collected (month)" value={fmtMVR(s?.fees_collected_month)} icon={Wallet} tone="green" /><StatCard label="Outstanding fees" value={fmtMVR(s?.fees_outstanding)} icon={AlertCircle} tone="red" hint={`${fmtMVR(s?.fees_overdue)} overdue`} /><StatCard label="Income (month)" value={fmtMVR(tx?.inc)} icon={Wallet} tone="blue" /><StatCard label="Expenses (month)" value={fmtMVR(tx?.exp)} icon={Receipt} tone="amber" /></div>
      <div className="grid gap-4 lg:grid-cols-3"><div className="lg:col-span-2"><FeeChart /></div><AnnouncementsCard /></div></div>
  );
}

// ---------------- EXCO ----------------
function ExcoDashboard() {
  const { data: s } = useStats();
  const { data: plan } = useQuery({ queryKey: ["dashboard", "plan-progress"], queryFn: async () => {
    const { data } = await supabase.from("work_plan_activities").select("status,progress_pct"); const a = data ?? [];
    return { total: a.length, done: a.filter((x) => x.status === "completed").length, delayed: a.filter((x) => x.status === "delayed").length, avg: a.length ? Math.round(a.reduce((t, x) => t + x.progress_pct, 0) / a.length) : 0 };
  } });
  const { data: minutes } = useQuery({ queryKey: ["dashboard", "minutes"], queryFn: async () => (await supabase.from("meeting_minutes").select("id,title,meeting_date").order("meeting_date", { ascending: false }).limit(4)).data ?? [] });
  return (
    <div className="space-y-5"><QuickActions items={[{ to: "/exco", label: "EXCO hub", icon: Landmark }, { to: "/work-plans", label: "Work plans", icon: Target }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Upcoming meetings" value={s?.upcoming_exco_meetings ?? "…"} icon={Landmark} tone="blue" /><StatCard label="Plan activities" value={plan?.total ?? "…"} icon={Target} /><StatCard label="Completed" value={plan?.done ?? "…"} icon={UserCheck} tone="green" /><StatCard label="Delayed" value={plan?.delayed ?? "…"} icon={AlertCircle} tone="red" hint={`Avg progress ${plan?.avg ?? 0}%`} /></div>
      <div className="grid gap-4 md:grid-cols-3"><UpcomingCard meetings /><Card><CardHeader><CardTitle>Latest minutes</CardTitle></CardHeader><CardContent className="pt-3">{!minutes?.length ? <p className="py-4 text-center text-sm text-muted-foreground">No minutes yet.</p> : <ul className="divide-y">{minutes.map((m) => <li key={m.id} className="py-2.5 text-sm"><p className="font-semibold">{m.title}</p><p className="text-xs text-muted-foreground">{fmtDate(m.meeting_date)}</p></li>)}</ul>}</CardContent></Card><AnnouncementsCard /></div></div>
  );
}

// ---------------- PARENT ----------------
function ParentDashboard() {
  const { today } = useSettings();
  const { data: kids } = useQuery({ queryKey: ["dashboard", "parent-kids"], queryFn: async () => {
    const t = today(); const from = new Date(new Date(t).getTime() - 30 * 864e5).toISOString().slice(0, 10);
    const { data: children } = await supabase.from("children").select("id,full_name,reg_no,photo_path,status,training_groups(name)").order("full_name");
    const ids = (children ?? []).map((c) => c.id);
    const [att, pr, fees] = await Promise.all([
      supabase.from("children_attendance").select("child_id,status,training_sessions!inner(session_date)").in("child_id", ids).gte("training_sessions.session_date", from),
      supabase.from("prayer_attendance").select("child_id,status").in("child_id", ids).gte("prayer_date", from),
      supabase.from("v_monthly_fees").select("child_id,balance,effective_status,fee_month").in("child_id", ids).in("effective_status", ["pending", "partially_paid", "overdue"]),
    ]);
    return (children ?? []).map((c) => {
      const a = (att.data ?? []).filter((x) => x.child_id === c.id), p = (pr.data ?? []).filter((x) => x.child_id === c.id), f = (fees.data ?? []).filter((x) => x.child_id === c.id);
      return { ...c, attPct: pct(a.filter((x) => x.status === "present" || x.status === "late").length, a.length), attN: a.length, prayPct: pct(p.filter((x) => x.status === "present" || x.status === "late").length, p.length), prayN: p.length,
        owed: f.reduce((t, x) => t + Number(x.balance), 0), overdue: f.some((x) => x.effective_status === "overdue") };
    });
  } });
  return (
    <div className="space-y-5">
      {!kids ? <Skeleton className="h-40" /> : !kids.length ? <Card><EmptyState icon={Baby} title="No children linked yet" hint="Ask the academy administrator to link your child to your account." /></Card> :
        <div className="stagger grid gap-4 md:grid-cols-2">{kids.map((k) => (
          <Card key={k.id}><CardContent className="space-y-4">
            <div className="flex items-center gap-3"><SignedAvatar path={k.photo_path} name={k.full_name} size={56} /><div className="min-w-0 flex-1"><p className="truncate text-lg font-bold">{k.full_name}</p><p className="text-xs text-muted-foreground">{k.reg_no} · {(k.training_groups as unknown as { name: string } | null)?.name ?? "No group"}</p></div><StatusBadge status={k.status} /></div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-secondary/70 p-2.5"><p className="tnum text-xl font-bold">{k.attN ? `${k.attPct}%` : "—"}</p><p className="text-[11px] text-muted-foreground">Practice (30d)</p></div>
              <div className="rounded-lg bg-secondary/70 p-2.5"><p className="tnum text-xl font-bold">{k.prayN ? `${k.prayPct}%` : "—"}</p><p className="text-[11px] text-muted-foreground">Prayer (30d)</p></div>
              <div className={`rounded-lg p-2.5 ${k.overdue ? "bg-destructive/10" : "bg-secondary/70"}`}><p className="tnum text-xl font-bold">{k.owed ? fmtMVR(k.owed).replace("MVR ", "") : "0"}</p><p className="text-[11px] text-muted-foreground">{k.overdue ? "Overdue MVR" : "Owing MVR"}</p></div>
            </div>
            <div className="flex gap-2"><Link to={`/children/${k.id}`} className="flex-1"><Button variant="outline" className="w-full">Profile</Button></Link><Link to={`/fees?child=${k.id}`} className="flex-1"><Button variant="secondary" className="w-full">Fees</Button></Link></div>
          </CardContent></Card>))}</div>}
      <div className="grid gap-4 md:grid-cols-2"><UpcomingCard /><AnnouncementsCard /></div>
    </div>
  );
}

export default function Dashboard() {
  const { roles, profile, hasRole } = useAuth();
  const role = roles.includes("super_admin") || roles.includes("academy_admin") ? "admin" : roles.includes("coach") ? "coach" : roles.includes("finance_officer") ? "finance" : roles.includes("exco_member") ? "exco" : roles.includes("imam") ? "imam" : "parent";
  void hasRole; void fmtMonth; void Badge;
  const hour = new Date().getHours(); const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <div>
      <PageHeader title={`${greet}, ${profile?.full_name?.split(" ")[0] ?? ""}`} description={{ admin: "Academy overview", coach: "Your day at a glance", finance: "Financial overview", exco: "EXCO overview", imam: "Prayer attendance", parent: "Your children" }[role]} />
      {role === "admin" ? <AdminDashboard /> : role === "coach" ? <CoachDashboard /> : role === "finance" ? <FinanceDashboard /> : role === "exco" ? <ExcoDashboard /> : role === "imam" ? <ImamDashboard /> : <ParentDashboard />}
    </div>
  );
}
