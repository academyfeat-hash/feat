import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogIn, LogOut, Clock, AlertTriangle, WifiOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, PageHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useOnline } from "@/components/NetworkStatus";
import { fmtDuration, fmtTime, errMsg, cn } from "@/lib/utils";
import type { CoachPunch } from "@/types";
import { CoachAttendanceTable } from "./CoachAttendanceTable";

export function PunchCard({ compact = false }: { compact?: boolean }) {
  const { coachId } = useAuth(); const { tz, today } = useSettings(); const qc = useQueryClient(); const { toast } = useToast(); const online = useOnline();
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const { data: rows } = useQuery({ queryKey: ["punch-today", coachId, today()], enabled: !!coachId, queryFn: async () => {
    const { data, error } = await supabase.from("coach_attendance").select("*").eq("coach_id", coachId!).gte("work_date", today()).lte("work_date", today()).order("punch_in");
    if (error) throw error; return data as CoachPunch[];
  } });
  const { data: open } = useQuery({ queryKey: ["punch-open", coachId], enabled: !!coachId, queryFn: async () => {
    const { data, error } = await supabase.from("coach_attendance").select("*").eq("coach_id", coachId!).is("punch_out", null).maybeSingle();
    if (error) throw error; return data as CoachPunch | null;
  } });
  const done = (rows ?? []).filter((r) => r.punch_out).reduce((s, r) => s + (r.duration_minutes ?? 0), 0);
  const runningMs = open ? Math.max(0, now - new Date(open.punch_in).getTime()) : 0;
  const openFromPast = open && open.work_date !== today();
  const secs = Math.floor(runningMs / 1000);
  const fmtClock = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const totalToday = done + Math.floor(runningMs / 60000);

  const m = useMutation({
    mutationFn: async (kind: "in" | "out") => { const { error } = await supabase.rpc(kind === "in" ? "punch_in" : "punch_out"); if (error) throw error; return kind; },
    onSuccess: (k) => { toast(k === "in" ? "Punched in — have a great session!" : "Punched out — thank you!"); qc.invalidateQueries({ queryKey: ["punch-today"] }); qc.invalidateQueries({ queryKey: ["punch-open"] }); qc.invalidateQueries({ queryKey: ["coach-att"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => toast(errMsg(e), "error"),
  });

  if (!coachId) return <Card><CardContent className="text-sm text-muted-foreground">Your login isn't linked to a coach profile yet. Ask an administrator to link it.</CardContent></Card>;
  return (
    <Card className={cn("overflow-hidden", open ? "ring-2 ring-success/40" : "")}>
      <CardContent className={cn("flex flex-col items-center gap-4 text-center", compact ? "py-5" : "py-8")}>
        <Badge tone={open ? "green" : "gray"}>{open ? "● On duty" : "Off duty"}</Badge>
        <div>
          <p className={cn("tnum font-display font-bold tracking-wider text-primary", compact ? "text-5xl" : "text-7xl")}>{open ? fmtClock(secs) : "00:00:00"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{open ? `Since ${fmtTime(open.punch_in, tz)}${open.is_late ? " · marked late" : ""}` : "Not punched in"}</p>
        </div>
        {openFromPast && <p className="flex items-center gap-2 rounded-lg bg-warning/15 p-3 text-sm text-warning"><AlertTriangle className="h-4 w-4" />You never punched out on a previous day. Ask an administrator to correct it, then you can punch in again.</p>}
        {!online && <p className="flex items-center gap-2 text-sm text-warning"><WifiOff className="h-4 w-4" />Punching needs a connection so the time is recorded accurately.</p>}
        {open
          ? <Button size="xl" variant="destructive" className="h-20 w-full max-w-xs text-xl" loading={m.isPending} disabled={!online} onClick={() => m.mutate("out")}><LogOut className="h-6 w-6" />PUNCH OUT</Button>
          : <Button size="xl" variant="success" className="h-20 w-full max-w-xs text-xl" loading={m.isPending} disabled={!online || !!openFromPast} onClick={() => m.mutate("in")}><LogIn className="h-6 w-6" />PUNCH IN</Button>}
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="h-4 w-4" />Today's total: <b className="tnum text-foreground">{fmtDuration(totalToday)}</b></p>
        {(rows?.length ?? 0) > 0 && <div className="flex flex-wrap justify-center gap-2 text-xs text-muted-foreground">{rows!.map((r) => <span key={r.id} className="tnum rounded-md bg-secondary px-2 py-1">{fmtTime(r.punch_in, tz)} → {r.punch_out ? fmtTime(r.punch_out, tz) : "…"}</span>)}</div>}
      </CardContent>
    </Card>
  );
}

export default function PunchPage() {
  const { coachId } = useAuth();
  return (
    <div className="stagger space-y-5">
      <PageHeader title="Coach Punch" description="Record your arrival and departure." />
      <div className="mx-auto max-w-xl"><PunchCard /></div>
      <Card><CardContent><h3 className="mb-3 font-semibold">My attendance</h3><CoachAttendanceTable coachId={coachId} /></CardContent></Card>
    </div>
  );
}
