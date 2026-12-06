import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search, Download, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import { SignedAvatar } from "@/components/SignedImage";
import { ChildForm } from "./ChildForm";
import { exportPdf, exportXlsx } from "@/lib/export";
import { age, fmtDate } from "@/lib/utils";
import type { Child } from "@/types";

type Row = Child & { training_groups: { name: string } | null; coaches: { full_name: string } | null };

export default function ChildrenPage() {
  const { hasRole, roles } = useAuth(); const nav = useNavigate(); const [sp, setSp] = useSearchParams();
  const isAdmin = roles.includes("super_admin") || roles.includes("academy_admin");
  const [q, setQ] = React.useState(""); const [gender, setGender] = React.useState(""); const [group, setGroup] = React.useState(""); const [coach, setCoach] = React.useState("");
  const [status, setStatus] = React.useState(""); const [ageMin, setAgeMin] = React.useState(""); const [ageMax, setAgeMax] = React.useState("");
  const [form, setForm] = React.useState(sp.get("new") === "1" && isAdmin);
  React.useEffect(() => { if (sp.get("new")) { sp.delete("new"); setSp(sp, { replace: true }); } /* eslint-disable-next-line */ }, []);
  const { data, isLoading } = useQuery({ queryKey: ["children"], queryFn: async () => {
    const { data, error } = await supabase.from("children").select("*, training_groups(name), coaches!children_assigned_coach_id_fkey(full_name)").order("full_name"); if (error) throw error; return data as unknown as Row[];
  } });
  const { data: groups } = useQuery({ queryKey: ["groups-opt-all"], queryFn: async () => (await supabase.from("training_groups").select("id,name").order("name")).data ?? [] });
  const { data: coaches } = useQuery({ queryKey: ["coaches-opt-all"], queryFn: async () => (await supabase.from("coaches").select("id,full_name").order("full_name")).data ?? [] });

  const rows = React.useMemo(() => (data ?? []).filter((c) => {
    const s = q.trim().toLowerCase();
    if (s && !(c.full_name.toLowerCase().includes(s) || (c.reg_no ?? "").toLowerCase().includes(s) || c.guardian_name.toLowerCase().includes(s) || c.guardian_phone.includes(s))) return false;
    if (gender && c.gender !== gender) return false; if (group && c.training_group_id !== group) return false; if (coach && c.assigned_coach_id !== coach) return false; if (status && c.status !== status) return false;
    const a = age(c.date_of_birth) ?? 0; if (ageMin && a < Number(ageMin)) return false; if (ageMax && a > Number(ageMax)) return false; return true;
  }), [data, q, gender, group, coach, status, ageMin, ageMax]);

  const exportRows = () => rows.map((c) => ({ "Reg no": c.reg_no ?? "", Name: c.full_name, Gender: c.gender, Age: age(c.date_of_birth) ?? "", DOB: fmtDate(c.date_of_birth), Group: c.training_groups?.name ?? "", Coach: c.coaches?.full_name ?? "", Category: c.sport_category ?? "", Guardian: c.guardian_name, Phone: c.guardian_phone, Status: c.status, Registered: fmtDate(c.registration_date) }));
  void hasRole;
  return (
    <div>
      <PageHeader title="Children" description={`${rows.length} of ${data?.length ?? 0} shown`} actions={<>
        {isAdmin && <><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportXlsx("children-registry", exportRows(), "Children")}><Download className="h-4 w-4" />Excel</Button>
          <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportPdf("children-registry", "Children Registry", exportRows(), `${rows.length} children`, true)}><Download className="h-4 w-4" />PDF</Button>
          <Button onClick={() => setForm(true)}><Plus className="h-4 w-4" />Register child</Button></>}</>} />
      {(data?.length ?? 0) > 1 && (
        <Card className="mb-4 space-y-3 p-3">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search name, reg. number, parent, phone…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {roles.some((r) => r !== "parent") && <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
            <Select value={gender} onChange={(e) => setGender(e.target.value)} aria-label="Gender"><option value="">All genders</option><option value="male">Male</option><option value="female">Female</option></Select>
            <Select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group"><option value="">All groups</option>{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>
            <Select value={coach} onChange={(e) => setCoach(e.target.value)} aria-label="Coach"><option value="">All coaches</option>{coaches?.map((g) => <option key={g.id} value={g.id}>{g.full_name}</option>)}</Select>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option><option value="graduated">Graduated</option></Select>
            <Input type="number" min={0} placeholder="Age from" value={ageMin} onChange={(e) => setAgeMin(e.target.value)} /><Input type="number" min={0} placeholder="Age to" value={ageMax} onChange={(e) => setAgeMax(e.target.value)} />
          </div>}
        </Card>)}
      <Card>
        <DataTable loading={isLoading} rows={rows} rowKey={(r) => r.id} onRowClick={(r) => nav(`/children/${r.id}`)}
          empty={<EmptyState icon={Users} title={data?.length ? "No children match your filters" : "No children yet"} hint={isAdmin && !data?.length ? "Register the first child to get started." : undefined} action={isAdmin && !data?.length ? <Button onClick={() => setForm(true)}><Plus className="h-4 w-4" />Register child</Button> : undefined} />}
          columns={[
            { header: "Child", cell: (c) => <div className="flex items-center gap-3"><SignedAvatar path={c.photo_path} name={c.full_name} size={38} /><div className="min-w-0"><p className="truncate font-semibold">{c.full_name}</p><p className="text-xs text-muted-foreground">{c.reg_no}</p></div></div> },
            { header: "Age", cell: (c) => age(c.date_of_birth), hideBelow: "sm", className: "tnum" },
            { header: "Group", cell: (c) => c.training_groups?.name ?? "—", hideBelow: "md" }, { header: "Coach", cell: (c) => c.coaches?.full_name ?? "—", hideBelow: "lg" },
            { header: "Guardian", cell: (c) => <div><p>{c.guardian_name}</p><p className="text-xs text-muted-foreground">{c.guardian_phone}</p></div>, hideBelow: "lg" },
            { header: "Status", cell: (c) => <StatusBadge status={c.status} /> },
          ]} />
      </Card>
      <ChildForm open={form} onClose={() => setForm(false)} />
    </div>
  );
}
