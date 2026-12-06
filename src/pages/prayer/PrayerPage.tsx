import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Save, Download, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Input, Select, FormField } from "@/components/ui/form";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, PageHeader, Tabs, Skeleton } from "@/components/ui/misc";
import { SignedAvatar } from "@/components/SignedImage";
import { useToast } from "@/components/ui/toast";
import { StatusButtons, STATUS_META } from "@/pages/attendance/AttendancePage";
import { submitWithQueue } from "@/lib/offlineQueue";
import { exportPdf, exportXlsx } from "@/lib/export";
import { cn, errMsg, fmtDate, fmtMonth, monthEnd, monthStart, monthStr, pct, daysInMonth } from "@/lib/utils";
import type { AttStatus } from "@/types";

function usePrayers(onlyEnabled = true) {
  return useQuery({ queryKey: ["prayers", onlyEnabled], queryFn: async () => { let q = supabase.from("prayer_categories").select("*").order("sort_order"); if (onlyEnabled) q = q.eq("is_enabled", true); return (await q).data ?? []; } });
}

function Daily({ canMark }: { canMark: boolean }) {
  const { today, editWindowDays } = useSettings(); const { roles } = useAuth(); const admin = roles.includes("super_admin") || roles.includes("academy_admin");
  const { toast } = useToast(); const qc = useQueryClient(); const { data: prayers } = usePrayers();
  const [date, setDate] = React.useState(today()); const [prayer, setPrayer] = React.useState(""); const [group, setGroup] = React.useState("");
  const [marks, setMarks] = React.useState<Record<string, AttStatus>>({}); const [dirty, setDirty] = React.useState(false); const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (!prayer && prayers?.length) setPrayer(prayers[0].id); }, [prayers, prayer]);
  const { data: groups } = useQuery({ queryKey: ["groups-opt-all"], queryFn: async () => (await supabase.from("training_groups").select("id,name").order("name")).data ?? [] });
  const { data, isLoading } = useQuery({ queryKey: ["prayer-daily", date, prayer, group], enabled: !!prayer, queryFn: async () => {
    let q = supabase.from("children").select("id,full_name,reg_no,photo_path").eq("status", "active").order("full_name"); if (group) q = q.eq("training_group_id", group);
    const { data: kids, error } = await q; if (error) throw error;
    const { data: ex } = await supabase.from("prayer_attendance").select("child_id,status").eq("prayer_id", prayer).eq("prayer_date", date);
    return { kids: kids ?? [], existing: Object.fromEntries((ex ?? []).map((r) => [r.child_id, r.status as AttStatus])) };
  } });
  React.useEffect(() => { if (data) { setMarks(data.existing); setDirty(false); } }, [data]);
  const locked = !admin && date < new Date(new Date(today() + "T00:00:00Z").getTime() - editWindowDays * 864e5).toISOString().slice(0, 10);
  const readOnly = !canMark || locked;
  async function save() {
    setSaving(true);
    try {
      const pn = prayers?.find((p) => p.id === prayer)?.name;
      const r = await submitWithQueue("prayer", { p_prayer: prayer, p_date: date, p_records: Object.entries(marks).map(([child_id, status]) => ({ child_id, status })) }, `Prayer attendance — ${pn} · ${fmtDate(date)}`);
      if (r.queued) toast("You're offline — saved on this device and will sync automatically.", "info"); else { toast(r.rejected.length ? `${r.saved} saved, ${r.rejected.length} rejected` : `Prayer attendance saved (${r.saved})`, r.rejected.length ? "error" : "success"); }
      setDirty(false); qc.invalidateQueries({ queryKey: ["prayer-month"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (e) { toast(errMsg(e), "error"); } finally { setSaving(false); }
  }
  const counts = { present: 0, absent: 0, late: 0, excused: 0 }; Object.values(marks).forEach((s) => counts[s]++);
  return (
    <div className="space-y-4 pb-24">
      <Card className="p-3"><div className="grid gap-3 sm:grid-cols-3">
        <FormField label="Date"><Input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} /></FormField>
        <FormField label="Prayer"><Select value={prayer} onChange={(e) => setPrayer(e.target.value)}>{prayers?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></FormField>
        <FormField label="Group"><Select value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All children</option>{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></FormField></div></Card>
      {locked && canMark && <p className="flex items-center gap-2 rounded-lg bg-warning/15 p-3 text-sm font-medium text-warning"><Lock className="h-4 w-4" />Outside the {editWindowDays}-day editing window — ask an administrator.</p>}
      {!prayers?.length ? <Card><EmptyState title="No prayer sessions enabled" hint="An administrator can enable prayer sessions in Settings." /></Card>
        : isLoading ? <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div> : !data?.kids.length ? <Card><EmptyState title="No children found" /></Card> : <>
          <div className="flex flex-wrap items-center gap-2 text-sm">{(Object.keys(STATUS_META) as AttStatus[]).map((s) => <span key={s} className="tnum rounded-full bg-card px-3 py-1 font-semibold shadow-sm"><span className={STATUS_META[s].cls}>{STATUS_META[s].label}</span> {counts[s]}</span>)}
            {!readOnly && <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { const m = { ...marks }; data.kids.forEach((k) => { if (!m[k.id]) m[k.id] = "present"; }); setMarks(m); setDirty(true); }}><CheckCheck className="h-4 w-4" />Rest present</Button>}</div>
          <div className="stagger space-y-2">{data.kids.map((k) => (<Card key={k.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex min-w-0 items-center gap-3"><SignedAvatar path={k.photo_path} name={k.full_name} size={44} /><div className="min-w-0"><p className="truncate font-semibold">{k.full_name}</p><p className="text-xs text-muted-foreground">{k.reg_no}</p></div></div>
            {readOnly ? <span className={cn("text-sm font-semibold", marks[k.id] && STATUS_META[marks[k.id]].cls)}>{marks[k.id] ? STATUS_META[marks[k.id]].label : "Not marked"}</span> : <div className="sm:w-80"><StatusButtons value={marks[k.id]} onChange={(s) => { setMarks((m) => ({ ...m, [k.id]: s })); setDirty(true); }} /></div>}</Card>))}</div></>}
      {dirty && !readOnly && <div className="fixed inset-x-0 bottom-16 z-30 flex justify-center px-3 md:bottom-4 md:left-64"><Button size="lg" className="shadow-xl" loading={saving} onClick={save}><Save className="h-5 w-5" />Save prayer attendance ({Object.keys(marks).length})</Button></div>}
    </div>
  );
}

function Monthly() {
  const { tz } = useSettings(); const { data: prayers } = usePrayers(false); const [month, setMonth] = React.useState(monthStr(tz)); const [prayer, setPrayer] = React.useState(""); const [group, setGroup] = React.useState(""); const [view, setView] = React.useState("summary"); const [child, setChild] = React.useState("");
  const { data: groups } = useQuery({ queryKey: ["groups-opt-all"], queryFn: async () => (await supabase.from("training_groups").select("id,name").order("name")).data ?? [] });
  const { data, isLoading } = useQuery({ queryKey: ["prayer-month", month, prayer, group], queryFn: async () => {
    let cq = supabase.from("children").select("id,full_name,reg_no").order("full_name"); if (group) cq = cq.eq("training_group_id", group); const { data: kids } = await cq;
    let q = supabase.from("prayer_attendance").select("child_id,status,prayer_date,prayer_id").gte("prayer_date", monthStart(month)).lte("prayer_date", monthEnd(month)); if (prayer) q = q.eq("prayer_id", prayer);
    const { data: recs, error } = await q; if (error) throw error; return { kids: kids ?? [], recs: recs ?? [] };
  } });
  const stat = (id: string) => { const r = (data?.recs ?? []).filter((x) => x.child_id === id); const c = { present: 0, late: 0, absent: 0, excused: 0 }; r.forEach((x) => c[x.status as AttStatus]++); return { ...c, n: r.length, pct: pct(c.present + c.late, r.length) }; };
  const exportRows = () => (data?.kids ?? []).map((k) => { const s = stat(k.id); return { Child: k.full_name, "Reg no": k.reg_no ?? "", Present: s.present, Late: s.late, Absent: s.absent, Excused: s.excused, Marked: s.n, "%": s.pct }; });
  const selChild = child || data?.kids[0]?.id || "";
  const calCells = React.useMemo(() => { const first = new Date(`${month}-01T00:00:00`).getDay(); return [...Array(first).fill(null), ...Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)]; }, [month]);
  const dayStat = (d: string) => { const r = (data?.recs ?? []).filter((x) => x.child_id === selChild && x.prayer_date === d); return { n: r.length, p: r.filter((x) => x.status === "present" || x.status === "late").length }; };
  return (
    <div className="space-y-4">
      <Card className="p-3"><div className="grid gap-3 sm:grid-cols-3"><FormField label="Month"><Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></FormField>
        <FormField label="Prayer"><Select value={prayer} onChange={(e) => setPrayer(e.target.value)}><option value="">All prayers</option>{prayers?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></FormField>
        <FormField label="Group"><Select value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All children</option>{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></FormField></div></Card>
      <div className="flex flex-wrap items-center justify-between gap-2"><Tabs value={view} onChange={setView} tabs={[{ value: "summary", label: "Summary" }, { value: "calendar", label: "Calendar" }]} />
        <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!data?.kids.length} onClick={() => exportXlsx(`prayer-${month}`, exportRows(), "Prayer")}><Download className="h-4 w-4" />Excel</Button><Button size="sm" variant="outline" disabled={!data?.kids.length} onClick={() => exportPdf(`prayer-${month}`, "Monthly Prayer Attendance", exportRows(), fmtMonth(month))}><Download className="h-4 w-4" />PDF</Button></div></div>
      {isLoading ? <Skeleton className="h-48" /> : !data?.kids.length ? <Card><EmptyState title="No children to show" /></Card> : view === "summary" ? (
        <Card className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs font-semibold uppercase text-muted-foreground"><th className="px-4 py-3">Child</th><th className="px-2 py-3 text-center">Present</th><th className="px-2 py-3 text-center">Late</th><th className="px-2 py-3 text-center">Absent</th><th className="px-2 py-3 text-center">Excused</th><th className="px-4 py-3 text-right">Attendance</th></tr></thead>
          <tbody>{data.kids.map((k) => { const s = stat(k.id); return <tr key={k.id} className="border-b last:border-0"><td className="px-4 py-2.5 font-medium">{k.full_name}</td><td className="tnum px-2 text-center text-success">{s.present}</td><td className="tnum px-2 text-center text-warning">{s.late}</td><td className="tnum px-2 text-center text-destructive">{s.absent}</td><td className="tnum px-2 text-center text-navy-500">{s.excused}</td><td className="tnum px-4 text-right font-bold">{s.n ? `${s.pct}%` : "—"}</td></tr>; })}</tbody></table></Card>
      ) : (<Card><CardContent><FormField label="Child" className="mb-3 max-w-xs"><Select value={selChild} onChange={(e) => setChild(e.target.value)}>{data.kids.map((k) => <option key={k.id} value={k.id}>{k.full_name}</option>)}</Select></FormField>
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-muted-foreground">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d}>{d}</div>)}</div>
        <div className="mt-1.5 grid grid-cols-7 gap-1.5">{calCells.map((d, i) => { const s = d ? dayStat(d) : { n: 0, p: 0 }; return <div key={i} className={cn("flex aspect-square flex-col items-center justify-center rounded-lg text-xs", !d && "invisible", !s.n ? "bg-secondary/60" : s.p === s.n ? "bg-success text-white" : s.p === 0 ? "bg-destructive text-white" : "bg-warning text-white")}><span className="tnum font-semibold">{d?.slice(8)}</span>{s.n > 0 && <span className="tnum text-[10px] font-bold">{s.p}/{s.n}</span>}</div>; })}</div>
        <p className="mt-3 text-xs text-muted-foreground">Each cell shows prayers attended / prayers recorded that day.</p></CardContent></Card>)}
    </div>
  );
}

export default function PrayerPage() {
  const { roles } = useAuth(); const canMark = roles.some((r) => ["super_admin", "academy_admin", "imam"].includes(r));
  const [sp] = React.useState(() => new URLSearchParams(window.location.search)); const [tab, setTab] = React.useState(sp.get("tab") === "monthly" || !canMark ? "monthly" : "daily");
  return (
    <div><PageHeader title="Prayer Attendance" description={canMark ? "Mark and review daily prayer attendance" : "Prayer attendance register"} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[...(canMark ? [{ value: "daily", label: "Daily marking" }] : []), { value: "monthly", label: "Monthly report" }]} /></div>
      {tab === "daily" ? <Daily canMark={canMark} /> : <Monthly />}</div>
  );
}
