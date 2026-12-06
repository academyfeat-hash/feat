import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Input, FormField, Select, Textarea } from "@/components/ui/form";
import { Badge, StatCard } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { DataTable } from "@/components/DataTable";
import { useToast } from "@/components/ui/toast";
import { exportXlsx, exportPdf } from "@/lib/export";
import { fmtDate, fmtDuration, fmtTime, monthEnd, monthStart, monthStr, errMsg, fmtMonth } from "@/lib/utils";
import { Clock, CalendarCheck2, AlarmClock, LogOut as Out } from "lucide-react";

type Row = { id: string; coach_id: string; work_date: string; punch_in: string; punch_out: string | null; duration_minutes: number | null; is_late: boolean; is_early_departure: boolean; corrected: boolean; coaches?: { full_name: string } | null };

const toLocalInput = (iso: string | null, tz: string) => {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return p.replace(" ", "T");
};
// interpret a datetime-local value as academy-timezone wall-clock time -> ISO
function fromLocalInput(v: string, tz: string) {
  if (!v) return null;
  const guess = new Date(v + ":00Z"); const shown = toLocalInput(guess.toISOString(), tz);
  const diff = new Date(shown + ":00Z").getTime() - guess.getTime();
  return new Date(guess.getTime() - diff).toISOString();
}

/** coachId given => single coach (own view). admin => all coaches + filter + corrections. */
export function CoachAttendanceTable({ coachId, admin = false }: { coachId?: string | null; admin?: boolean }) {
  const { tz } = useSettings(); const qc = useQueryClient(); const { toast } = useToast();
  const [month, setMonth] = React.useState(monthStr(tz)); const [coach, setCoach] = React.useState<string>(coachId ?? "");
  const [edit, setEdit] = React.useState<Row | null>(null); const [fin, setFin] = React.useState(""); const [fout, setFout] = React.useState(""); const [reason, setReason] = React.useState("");
  const { data: coaches } = useQuery({ queryKey: ["coaches-list"], enabled: admin, queryFn: async () => (await supabase.from("coaches").select("id,full_name").order("full_name")).data ?? [] });
  const { data: rows, isLoading } = useQuery({ queryKey: ["coach-att", coach, month, admin], queryFn: async () => {
    let q = supabase.from("coach_attendance").select("*, coaches(full_name)").gte("work_date", monthStart(month)).lte("work_date", monthEnd(month)).order("punch_in", { ascending: false });
    if (coach) q = q.eq("coach_id", coach); const { data, error } = await q; if (error) throw error; return data as unknown as Row[];
  } });
  const days = new Set((rows ?? []).map((r) => r.work_date)).size;
  const mins = (rows ?? []).reduce((s, r) => s + (r.duration_minutes ?? 0), 0);
  const lates = (rows ?? []).filter((r) => r.is_late).length, early = (rows ?? []).filter((r) => r.is_early_departure).length;
  const save = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc("admin_correct_coach_attendance", { p_id: edit!.id, p_punch_in: fromLocalInput(fin, tz), p_punch_out: fromLocalInput(fout, tz), p_reason: reason }); if (error) throw error; },
    onSuccess: () => { toast("Attendance corrected (logged in audit trail)"); setEdit(null); qc.invalidateQueries({ queryKey: ["coach-att"] }); },
    onError: (e) => toast(errMsg(e), "error"),
  });
  const exportRows = () => (rows ?? []).map((r) => ({ Coach: r.coaches?.full_name ?? "", Date: fmtDate(r.work_date), "Punch in": fmtTime(r.punch_in, tz), "Punch out": r.punch_out ? fmtTime(r.punch_out, tz) : "—", Duration: fmtDuration(r.duration_minutes), Late: r.is_late ? "Yes" : "", "Early departure": r.is_early_departure ? "Yes" : "", Corrected: r.corrected ? "Yes" : "" }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <FormField label="Month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" /></FormField>
        {admin && <FormField label="Coach"><Select value={coach} onChange={(e) => setCoach(e.target.value)} className="w-52"><option value="">All coaches</option>{coaches?.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</Select></FormField>}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={!rows?.length} onClick={() => exportXlsx(`coach-attendance-${month}`, exportRows())}><Download className="h-4 w-4" />Excel</Button>
          <Button variant="outline" size="sm" disabled={!rows?.length} onClick={() => exportPdf(`coach-attendance-${month}`, "Coach Attendance", exportRows(), fmtMonth(month))}><Download className="h-4 w-4" />PDF</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Days worked" value={days} icon={CalendarCheck2} tone="green" /><StatCard label="Total hours" value={fmtDuration(mins)} icon={Clock} />
        <StatCard label="Late arrivals" value={lates} icon={AlarmClock} tone="amber" /><StatCard label="Early departures" value={early} icon={Out} tone="red" />
      </div>
      <div className="surface">
        <DataTable loading={isLoading} rows={rows} rowKey={(r) => r.id} columns={[
          { header: "Date", cell: (r) => fmtDate(r.work_date, "EEE dd MMM") },
          ...(admin ? [{ header: "Coach", cell: (r: Row) => r.coaches?.full_name }] : []),
          { header: "In", cell: (r) => fmtTime(r.punch_in, tz), className: "tnum" }, { header: "Out", cell: (r) => (r.punch_out ? fmtTime(r.punch_out, tz) : <Badge tone="green">On duty</Badge>), className: "tnum" },
          { header: "Duration", cell: (r) => fmtDuration(r.duration_minutes), className: "tnum", hideBelow: "sm" },
          { header: "Flags", cell: (r) => <div className="flex flex-wrap gap-1">{r.is_late && <Badge tone="amber">Late</Badge>}{r.is_early_departure && <Badge tone="red">Early</Badge>}{r.corrected && <Badge tone="blue">Corrected</Badge>}</div> },
          ...(admin ? [{ header: "", cell: (r: Row) => <Button size="sm" variant="ghost" onClick={() => { setEdit(r); setFin(toLocalInput(r.punch_in, tz)); setFout(toLocalInput(r.punch_out, tz)); setReason(""); }}><Pencil className="h-3.5 w-3.5" />Correct</Button> }] : []),
        ]} />
      </div>
      <Dialog open={!!edit} onClose={() => setEdit(null)} title="Correct attendance" description="Every correction is stored with your name, the old values and the reason."
        footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.isPending} disabled={!reason.trim() || !fin} onClick={() => save.mutate()}>Save correction</Button></>}>
        <div className="space-y-3">
          <FormField label="Punch in"><Input type="datetime-local" value={fin} onChange={(e) => setFin(e.target.value)} /></FormField>
          <FormField label="Punch out" hint="Leave empty if still on duty"><Input type="datetime-local" value={fout} onChange={(e) => setFout(e.target.value)} /></FormField>
          <FormField label="Reason" required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
        </div>
      </Dialog>
    </div>
  );
}
