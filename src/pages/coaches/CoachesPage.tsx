import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Plus } from "lucide-react";
import ResourcePage from "@/components/ResourcePage";
import { PageHeader, StatusBadge, Tabs } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/toast";
import { CoachAttendanceTable } from "@/pages/attendance/CoachAttendanceTable";
import { errMsg, fmtDate } from "@/lib/utils";
import type { Coach, Group } from "@/types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function ScheduleEditor({ groupId }: { groupId: string }) {
  const qc = useQueryClient(); const { toast } = useToast(); const [d, setD] = React.useState("1"); const [s, setS] = React.useState("16:00"); const [e, setE] = React.useState("17:30"); const [loc, setLoc] = React.useState("");
  const { data } = useQuery({ queryKey: ["schedules", groupId], queryFn: async () => (await supabase.from("training_schedules").select("*").eq("group_id", groupId).order("weekday").order("start_time")).data ?? [] });
  const add = useMutation({ mutationFn: async () => { const { error } = await supabase.from("training_schedules").insert({ group_id: groupId, weekday: Number(d), start_time: s, end_time: e, location: loc || null }); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ["schedules", groupId] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); setLoc(""); }, onError: (x) => toast(errMsg(x), "error") });
  const del = useMutation({ mutationFn: async (id: string) => { const { error } = await supabase.from("training_schedules").delete().eq("id", id); if (error) throw error; }, onSuccess: () => { qc.invalidateQueries({ queryKey: ["schedules", groupId] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); } });
  return (
    <div className="space-y-3"><h4 className="text-sm font-semibold">Weekly training schedule</h4>
      {data?.map((r) => <div key={r.id} className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2 text-sm"><span><b>{DAYS[r.weekday]}</b> {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}{r.location ? ` · ${r.location}` : ""}</span><button aria-label="Remove" onClick={() => del.mutate(r.id)}><Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" /></button></div>)}
      {!data?.length && <p className="text-sm text-muted-foreground">No sessions scheduled.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5"><Select value={d} onChange={(x) => setD(x.target.value)}>{DAYS.map((n, i) => <option key={n} value={i}>{n}</option>)}</Select><Input type="time" value={s} onChange={(x) => setS(x.target.value)} /><Input type="time" value={e} onChange={(x) => setE(x.target.value)} /><Input placeholder="Location" value={loc} onChange={(x) => setLoc(x.target.value)} /><Button onClick={() => add.mutate()} loading={add.isPending}><Plus className="h-4 w-4" />Add</Button></div>
    </div>
  );
}

export default function CoachesPage() {
  const [tab, setTab] = React.useState("coaches");
  return (
    <div><PageHeader title="Coaches & Groups" description="Manage coaches, training groups, schedules and coach attendance" />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "coaches", label: "Coaches" }, { value: "groups", label: "Training groups" }, { value: "attendance", label: "Coach attendance" }]} /></div>
      {tab === "coaches" && <ResourcePage<Coach> cfg={{ embedded: true, title: "Coaches", noun: "Coach", table: "coaches", orderBy: { column: "full_name" }, searchText: (r) => `${r.full_name} ${r.email} ${r.phone}`,
        exportName: "coaches", exportRow: (r) => ({ Name: r.full_name, Phone: r.phone ?? "", Email: r.email ?? "", Specialization: r.specialization ?? "", Active: r.is_active ? "Yes" : "No", Joined: fmtDate(r.joined_on) }),
        columns: [{ header: "Coach", cell: (r) => <div><p className="font-semibold">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.specialization}</p></div> }, { header: "Phone", cell: (r) => r.phone ?? "—", hideBelow: "sm" }, { header: "E-mail", cell: (r) => r.email ?? "—", hideBelow: "md" }, { header: "Login", cell: (r) => (r.profile_id ? <StatusBadge status="active" /> : <span className="text-xs text-muted-foreground">No login</span>), hideBelow: "md" }, { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} /> }],
        fields: [{ name: "full_name", label: "Full name", required: true, full: true }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "E-mail", type: "email" }, { name: "specialization", label: "Specialization", placeholder: "e.g. Football, Fitness" }, { name: "joined_on", label: "Joined on", type: "date" }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true }],
        emptyHint: "To give a coach a login, create the user in Settings → Users with the Coach role." }} />}
      {tab === "groups" && <ResourcePage<Group & { coaches: { full_name: string } | null }> cfg={{ embedded: true, title: "Training groups", noun: "Group", table: "training_groups", select: "*, coaches(full_name)", orderBy: { column: "name" }, searchText: (r) => `${r.name} ${r.sport_category}`,
        columns: [{ header: "Group", cell: (r) => <div><p className="font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">{r.sport_category}</p></div> }, { header: "Ages", cell: (r) => (r.age_min != null || r.age_max != null ? `${r.age_min ?? "?"}–${r.age_max ?? "?"}` : "—"), hideBelow: "sm" }, { header: "Coach", cell: (r) => r.coaches?.full_name ?? "—" }, { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} /> }],
        fields: [{ name: "name", label: "Group name", required: true }, { name: "sport_category", label: "Sports category" }, { name: "age_min", label: "Min age", type: "number", min: 0, max: 30 }, { name: "age_max", label: "Max age", type: "number", min: 0, max: 30 }, { name: "coach_id", label: "Coach", type: "select", optionsQuery: { table: "coaches", label: "full_name", eq: ["is_active", true] } }, { name: "description", label: "Description", type: "textarea" }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true }],
        renderEditExtra: (r) => <ScheduleEditor groupId={r.id} /> }} />}
      {tab === "attendance" && <CoachAttendanceTable admin />}
    </div>
  );
}
