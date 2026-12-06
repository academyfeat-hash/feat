import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { get, set } from "idb-keyval";
import { CheckCheck, Save, Lock, CloudUpload, Download, ClipboardCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Input, Select, FormField } from "@/components/ui/form";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, PageHeader, Tabs, Skeleton } from "@/components/ui/misc";
import { SignedAvatar } from "@/components/SignedImage";
import { useToast } from "@/components/ui/toast";
import { submitWithQueue } from "@/lib/offlineQueue";
import { exportPdf, exportXlsx } from "@/lib/export";
import { cn, daysInMonth, errMsg, fmtDate, fmtMonth, isNetworkError, monthEnd, monthStart, monthStr, pct } from "@/lib/utils";
import type { AttStatus } from "@/types";

export const STATUS_META: Record<AttStatus, { label: string; short: string; cls: string; on: string }> = {
  present: { label: "Present", short: "P", cls: "text-success", on: "bg-success text-white" },
  absent: { label: "Absent", short: "A", cls: "text-destructive", on: "bg-destructive text-white" },
  late: { label: "Late", short: "L", cls: "text-warning", on: "bg-warning text-white" },
  excused: { label: "Excused", short: "E", cls: "text-navy-500", on: "bg-navy-500 text-white" },
};

export function StatusButtons({ value, onChange, disabled }: { value?: AttStatus; onChange: (s: AttStatus) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-4 gap-1.5" role="group">
      {(Object.keys(STATUS_META) as AttStatus[]).map((s) => (
        <button key={s} type="button" disabled={disabled} aria-pressed={value === s} onClick={() => onChange(s)}
          className={cn("press h-11 min-w-11 rounded-lg text-sm font-bold disabled:opacity-60 sm:min-w-14", value === s ? STATUS_META[s].on : "bg-secondary text-muted-foreground hover:bg-navy-100")}>
          <span className="sm:hidden">{STATUS_META[s].short}</span><span className="hidden sm:inline">{STATUS_META[s].label}</span>
        </button>))}
    </div>
  );
}

type Kid = { id: string; full_name: string; reg_no: string | null; photo_path: string | null };

/** Groups the current user may mark: admin = all; coach = own groups + groups of children visible to them */
export function useMarkableGroups() {
  const { roles, coachId } = useAuth(); const admin = roles.includes("super_admin") || roles.includes("academy_admin");
  return useQuery({ queryKey: ["markable-groups", admin, coachId], queryFn: async () => {
    const { data: g } = await supabase.from("training_groups").select("id,name,coach_id").eq("is_active", true).order("name");
    if (admin) return g ?? [];
    const { data: kids } = await supabase.from("children").select("training_group_id"); const ids = new Set((kids ?? []).map((k) => k.training_group_id));
    return (g ?? []).filter((x) => x.coach_id === coachId || ids.has(x.id));
  } });
}

function Daily() {
  const { roles } = useAuth(); const admin = roles.includes("super_admin") || roles.includes("academy_admin");
  const { today, editWindowDays } = useSettings(); const { toast } = useToast(); const qc = useQueryClient(); const [sp] = useSearchParams();
  const { data: groups } = useMarkableGroups();
  const [group, setGroup] = React.useState(sp.get("group") ?? ""); const [date, setDate] = React.useState(today());
  const [marks, setMarks] = React.useState<Record<string, AttStatus>>({}); const [notes] = React.useState<Record<string, string>>({}); const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false); const [rejected, setRejected] = React.useState<{ child_id: string; error: string }[]>([]);
  React.useEffect(() => { if (!group && groups?.length) setGroup(groups[0].id); }, [groups, group]);

  const { data: roster, isLoading } = useQuery({ queryKey: ["att-roster", group, date], enabled: !!group, queryFn: async () => {
    const ck = `roster:${group}`;
    try {
      const { data: kids, error } = await supabase.from("children").select("id,full_name,reg_no,photo_path").eq("training_group_id", group).eq("status", "active").order("full_name"); if (error) throw error;
      const { data: sess } = await supabase.from("training_sessions").select("id,status").eq("group_id", group).eq("session_date", date).maybeSingle();
      let existing: Record<string, AttStatus> = {};
      if (sess) { const { data: a } = await supabase.from("children_attendance").select("child_id,status").eq("session_id", sess.id); existing = Object.fromEntries((a ?? []).map((r) => [r.child_id, r.status as AttStatus])); }
      await set(ck, kids); return { kids: (kids ?? []) as Kid[], existing, cancelled: sess?.status === "cancelled", offline: false };
    } catch (e) {
      if (isNetworkError(e)) { const kids = (await get<Kid[]>(ck)) ?? []; if (kids.length) return { kids, existing: {}, cancelled: false, offline: true }; }
      throw e;
    }
  } });
  React.useEffect(() => { if (roster) { setMarks(roster.existing); setDirty(false); setRejected([]); } }, [roster]);

  const locked = !admin && date < new Date(new Date(today() + "T00:00:00Z").getTime() - editWindowDays * 864e5).toISOString().slice(0, 10);
  const counts = React.useMemo(() => { const c = { present: 0, absent: 0, late: 0, excused: 0 }; Object.values(marks).forEach((s) => c[s]++); return c; }, [marks]);
  const marked = Object.keys(marks).length; const total = roster?.kids.length ?? 0;
  const setOne = (id: string, s: AttStatus) => { setMarks((m) => ({ ...m, [id]: s })); setDirty(true); };

  async function save() {
    setSaving(true); setRejected([]);
    try {
      const g = groups?.find((x) => x.id === group);
      const records = Object.entries(marks).map(([child_id, status]) => ({ child_id, status, note: notes[child_id] ?? null }));
      const r = await submitWithQueue("attendance", { p_group: group, p_date: date, p_records: records }, `Practice attendance — ${g?.name ?? ""} · ${fmtDate(date)}`);
      if (r.queued) toast("You're offline — saved on this device. It will sync automatically.", "info");
      else { if (r.rejected.length) { setRejected(r.rejected); toast(`${r.saved} saved, ${r.rejected.length} rejected`, "error"); } else toast(`Attendance saved (${r.saved})`); setDirty(r.rejected.length > 0); }
      qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["att-month"] });
      if (r.queued) setDirty(false);
    } catch (e) { toast(errMsg(e), "error"); } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4 pb-24">
      <Card className="p-3"><div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Training date"><Input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} /></FormField>
        <FormField label="Training group"><Select value={group} onChange={(e) => setGroup(e.target.value)}>{!groups?.length && <option value="">No groups available</option>}{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></FormField>
      </div></Card>
      {locked && <p className="flex items-center gap-2 rounded-lg bg-warning/15 p-3 text-sm font-medium text-warning"><Lock className="h-4 w-4" />This date is outside the {editWindowDays}-day editing window. Ask an administrator to change it.</p>}
      {roster?.offline && <p className="flex items-center gap-2 rounded-lg bg-accent/20 p-3 text-sm font-medium"><CloudUpload className="h-4 w-4" />Showing the roster saved on this device. Existing marks for this date can't be loaded offline — new marks will sync later.</p>}
      {roster?.cancelled && <p className="rounded-lg bg-destructive/10 p-3 text-sm font-medium text-destructive">This session is cancelled.</p>}
      {rejected.length > 0 && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><p className="font-semibold">Some records were rejected:</p>{rejected.map((r) => <p key={r.child_id}>{roster?.kids.find((k) => k.id === r.child_id)?.full_name ?? r.child_id}: {r.error}</p>)}</div>}
      {isLoading ? <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div> : !group ? <Card><EmptyState icon={ClipboardCheck} title="No training group" hint="You have no groups assigned. Ask an administrator." /></Card>
        : !roster?.kids.length ? <Card><EmptyState title="No active children in this group" /></Card> : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {(Object.keys(STATUS_META) as AttStatus[]).map((s) => <span key={s} className="tnum rounded-full bg-card px-3 py-1 font-semibold shadow-sm"><span className={STATUS_META[s].cls}>{STATUS_META[s].label}</span> {counts[s]}</span>)}
              <span className="tnum ml-auto text-muted-foreground">{marked}/{total} marked</span>
              {!locked && <Button size="sm" variant="secondary" onClick={() => { const m: Record<string, AttStatus> = { ...marks }; roster.kids.forEach((k) => { if (!m[k.id]) m[k.id] = "present"; }); setMarks(m); setDirty(true); }}><CheckCheck className="h-4 w-4" />Rest present</Button>}
            </div>
            <div className="stagger space-y-2">{roster.kids.map((k) => (
              <Card key={k.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3"><SignedAvatar path={k.photo_path} name={k.full_name} size={44} /><div className="min-w-0"><p className="truncate font-semibold">{k.full_name}</p><p className="text-xs text-muted-foreground">{k.reg_no}</p></div></div>
                <div className="sm:w-80"><StatusButtons value={marks[k.id]} onChange={(s) => setOne(k.id, s)} disabled={locked || roster.cancelled} /></div>
              </Card>))}</div>
          </>)}
      {dirty && !locked && (
        <div className="fixed inset-x-0 bottom-16 z-30 flex justify-center px-3 md:bottom-4 md:left-64"><Button size="lg" className="shadow-xl" loading={saving} onClick={save}><Save className="h-5 w-5" />Save attendance ({marked})</Button></div>)}
    </div>
  );
}

function Monthly() {
  const { roles } = useAuth(); const isParent = roles.includes("parent") && !roles.some((r) => ["super_admin", "academy_admin", "coach", "imam", "finance_officer"].includes(r));
  const { tz } = useSettings(); const { data: groups } = useMarkableGroups();
  const [month, setMonth] = React.useState(monthStr(tz)); const [group, setGroup] = React.useState(""); const [child, setChild] = React.useState(""); const [view, setView] = React.useState("register");
  React.useEffect(() => { if (!group && groups?.length && !isParent) setGroup(groups[0].id); }, [groups, group, isParent]);
  const { data: kids } = useQuery({ queryKey: ["att-month-kids", group, isParent], queryFn: async () => {
    let q = supabase.from("children").select("id,full_name,reg_no").order("full_name"); if (!isParent) q = q.eq("training_group_id", group); const { data } = await q; return data ?? [];
  }, enabled: isParent || !!group });
  const { data: recs, isLoading } = useQuery({ queryKey: ["att-month", month, group, isParent, kids?.length], enabled: !!kids?.length, queryFn: async () => {
    const ids = (kids ?? []).map((k) => k.id);
    const { data, error } = await supabase.from("children_attendance").select("child_id,status,training_sessions!inner(session_date)").in("child_id", ids).gte("training_sessions.session_date", monthStart(month)).lte("training_sessions.session_date", monthEnd(month)); if (error) throw error;
    return (data ?? []).map((r) => ({ child_id: r.child_id, status: r.status as AttStatus, date: (r.training_sessions as unknown as { session_date: string }).session_date }));
  } });
  const dates = Array.from(new Set((recs ?? []).map((r) => r.date))).sort();
  const by = (cid: string, d: string) => recs?.find((r) => r.child_id === cid && r.date === d)?.status;
  const stat = (cid: string) => { const r = (recs ?? []).filter((x) => x.child_id === cid); return { n: r.length, att: r.filter((x) => x.status === "present" || x.status === "late").length }; };
  const groupTotal = (kids ?? []).reduce((a, k) => { const s = stat(k.id); return { n: a.n + s.n, att: a.att + s.att }; }, { n: 0, att: 0 });
  const exportRows = () => (kids ?? []).map((k) => { const s = stat(k.id); return { Child: k.full_name, "Reg no": k.reg_no ?? "", ...Object.fromEntries(dates.map((d) => [fmtDate(d, "dd"), (by(k.id, d) ? STATUS_META[by(k.id, d)!].short : "")])), Attended: s.att, Sessions: s.n, "%": pct(s.att, s.n) }; });
  const selChild = child || kids?.[0]?.id || "";
  const calCells = React.useMemo(() => { const first = new Date(`${month}-01T00:00:00`).getDay(); return [...Array(first).fill(null), ...Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)]; }, [month]);
  return (
    <div className="space-y-4">
      <Card className="p-3"><div className="grid gap-3 sm:grid-cols-3">
        <FormField label="Month"><Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></FormField>
        {!isParent && <FormField label="Group"><Select value={group} onChange={(e) => setGroup(e.target.value)}>{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></FormField>}
        {view === "calendar" && <FormField label="Child"><Select value={selChild} onChange={(e) => setChild(e.target.value)}>{kids?.map((k) => <option key={k.id} value={k.id}>{k.full_name}</option>)}</Select></FormField>}
      </div></Card>
      <div className="flex flex-wrap items-center justify-between gap-2"><Tabs value={view} onChange={setView} tabs={[{ value: "register", label: "Register" }, { value: "calendar", label: "Calendar" }]} />
        {!isParent && <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!kids?.length} onClick={() => exportXlsx(`attendance-${month}`, exportRows(), "Attendance")}><Download className="h-4 w-4" />Excel</Button><Button size="sm" variant="outline" disabled={!kids?.length} onClick={() => exportPdf(`attendance-${month}`, "Monthly Practice Attendance", exportRows(), `${groups?.find((g) => g.id === group)?.name ?? ""} · ${fmtMonth(month)} · group average ${pct(groupTotal.att, groupTotal.n)}%`, true)}><Download className="h-4 w-4" />PDF</Button></div>}</div>
      {isLoading ? <Skeleton className="h-48" /> : !kids?.length ? <Card><EmptyState title="No children to show" /></Card> : view === "register" ? (
        <Card className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><th className="sticky left-0 bg-card px-3 py-2.5 text-left text-xs font-semibold uppercase text-muted-foreground">Child</th>{dates.map((d) => <th key={d} className="tnum px-1.5 py-2.5 text-center text-xs font-semibold text-muted-foreground">{fmtDate(d, "dd")}</th>)}<th className="px-3 py-2.5 text-right text-xs font-semibold uppercase text-muted-foreground">%</th></tr></thead>
          <tbody>{kids.map((k) => { const s = stat(k.id); return <tr key={k.id} className="border-b last:border-0"><td className="sticky left-0 whitespace-nowrap bg-card px-3 py-2 font-medium">{k.full_name}</td>{dates.map((d) => { const st = by(k.id, d); return <td key={d} className={cn("px-1.5 py-2 text-center text-xs font-bold", st && STATUS_META[st].cls)}>{st ? STATUS_META[st].short : "·"}</td>; })}<td className="tnum px-3 py-2 text-right font-bold">{s.n ? `${pct(s.att, s.n)}%` : "—"}</td></tr>; })}</tbody></table>
          {!dates.length && <p className="p-6 text-center text-sm text-muted-foreground">No sessions recorded this month.</p>}
          {dates.length > 0 && <p className="border-t px-3 py-2.5 text-xs text-muted-foreground">Group attendance: <b className="text-foreground">{pct(groupTotal.att, groupTotal.n)}%</b> · P present · L late (counted as attended) · A absent · E excused</p>}</Card>
      ) : (
        <Card><CardContent><div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-muted-foreground">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d}>{d}</div>)}</div>
          <div className="mt-1.5 grid grid-cols-7 gap-1.5">{calCells.map((d, i) => { const st = d ? by(selChild, d) : undefined; return <div key={i} className={cn("flex aspect-square flex-col items-center justify-center rounded-lg text-xs", !d && "invisible", st ? STATUS_META[st].on : "bg-secondary/60")}><span className="tnum font-semibold">{d?.slice(8)}</span>{st && <span className="text-[10px] font-bold">{STATUS_META[st].short}</span>}</div>; })}</div>
          <p className="mt-3 text-sm">Attendance this month: <b className="tnum">{pct(stat(selChild).att, stat(selChild).n)}%</b> ({stat(selChild).att}/{stat(selChild).n} sessions)</p></CardContent></Card>)}
    </div>
  );
}

export default function AttendancePage() {
  const { roles } = useAuth(); const parentOnly = roles.includes("parent") && !roles.some((r) => ["super_admin", "academy_admin", "coach", "finance_officer", "imam"].includes(r));
  const [tab, setTab] = React.useState(parentOnly ? "monthly" : "daily");
  return (
    <div><PageHeader title="Practice Attendance" description={parentOnly ? "Your child's attendance" : "Mark and review training attendance"} />
      {!parentOnly && <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "daily", label: "Daily marking" }, { value: "monthly", label: "Monthly register" }]} /></div>}
      {tab === "daily" && !parentOnly ? <Daily /> : <Monthly />}</div>
  );
}
