import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Select, FormField } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/misc";
import { Attachments } from "@/components/Attachments";
import ResourcePage from "@/components/ResourcePage";
import { useToast } from "@/components/ui/toast";
import { errMsg, fmtDate, fmtMVR } from "@/lib/utils";

type Activity = { id: string; title: string; activity_type: string; description: string | null; activity_date: string; location: string | null; organizer: string | null; responsible_staff: string | null; budget: number; expenses: number; outcomes: string | null; is_archived: boolean };
type Part = { id: string; child_id: string | null; name: string | null; role: string | null; children: { full_name: string } | null };
const TYPES = ["Community activity", "Training camp", "Friendly match", "Workshop", "Outreach", "Trip", "Other"];

function Participants({ activity }: { activity: Activity }) {
  const { toast } = useToast(); const qc = useQueryClient(); const [childId, setChildId] = React.useState(""); const [name, setName] = React.useState("");
  const { data } = useQuery({ queryKey: ["act-parts", activity.id], queryFn: async () => (await supabase.from("activity_participants").select("id,child_id,name,role,children(full_name)").eq("activity_id", activity.id)).data as unknown as Part[] });
  const { data: kids } = useQuery({ queryKey: ["kids-opt"], staleTime: 60_000, queryFn: async () => (await supabase.from("children").select("id,full_name").eq("status", "active").order("full_name")).data ?? [] });
  const reload = () => qc.invalidateQueries({ queryKey: ["act-parts", activity.id] });
  async function add() { try { const row: Record<string, unknown> = childId ? { activity_id: activity.id, child_id: childId } : { activity_id: activity.id, name: name.trim() }; const { error } = await supabase.from("activity_participants").insert(row); if (error) throw error; setChildId(""); setName(""); reload(); } catch (e) { toast(/duplicate/i.test(errMsg(e)) ? "Already a participant" : errMsg(e), "error"); } }
  async function rm(id: string) { const { error } = await supabase.from("activity_participants").delete().eq("id", id); if (error) toast(errMsg(error), "error"); else reload(); }
  return (<div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Participants ({data?.length ?? 0})</p>
    <div className="flex flex-wrap gap-2"><Select className="min-w-48 flex-1" value={childId} onChange={(e) => { setChildId(e.target.value); setName(""); }}><option value="">Academy child…</option>{kids?.map((k) => <option key={k.id} value={k.id}>{k.full_name}</option>)}</Select><Input className="min-w-40 flex-1" placeholder="…or external name" value={name} disabled={!!childId} onChange={(e) => setName(e.target.value)} /><Button variant="secondary" disabled={!childId && !name.trim()} onClick={add}><UserPlus className="h-4 w-4" />Add</Button></div>
    <div className="flex flex-wrap gap-1.5">{data?.map((p) => <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-secondary py-1 pl-3 pr-1.5 text-sm">{p.children?.full_name ?? p.name}<button aria-label="Remove" onClick={() => rm(p.id)} className="rounded-full p-1 hover:bg-destructive/10"><Trash2 className="h-3 w-3" /></button></span>)}</div></div>);
}

export default function ActivitiesPage() {
  const [arch, setArch] = React.useState("active");
  return <ResourcePage<Activity> cfg={{ title: "Activities", noun: "Activity", description: "Academy and community activities, participants and outcomes", table: "activities", orderBy: { column: "activity_date", ascending: false }, createdByField: "created_by", searchText: (r) => `${r.title} ${r.location} ${r.activity_type}`, exportName: "activities", dialogWide: true,
    exportRow: (r) => ({ Title: r.title, Type: r.activity_type, Date: fmtDate(r.activity_date), Location: r.location ?? "", Budget: r.budget, Expenses: r.expenses }),
    filters: [{ label: "Archive", options: [{ value: "active", label: "Active" }, { value: "archived", label: "Archived" }], apply: (r, v) => (v === "archived" ? r.is_archived : !r.is_archived) }],
    columns: [{ header: "Activity", cell: (r) => <div><p className="font-semibold">{r.title}</p><p className="text-xs text-muted-foreground">{r.activity_type}{r.location ? ` · ${r.location}` : ""}</p></div> }, { header: "Date", cell: (r) => fmtDate(r.activity_date), className: "whitespace-nowrap" }, { header: "Budget / spent", cell: (r) => `${fmtMVR(r.budget)} / ${fmtMVR(r.expenses)}`, hideBelow: "md" }, { header: "", cell: (r) => (r.is_archived ? <Badge tone="gray">Archived</Badge> : null) }],
    fields: [{ name: "title", label: "Title", required: true, full: true }, { name: "activity_type", label: "Type", type: "select", required: true, defaultValue: "Community activity", options: TYPES.map((t) => ({ value: t, label: t })) }, { name: "activity_date", label: "Date", type: "date", required: true }, { name: "location", label: "Location" }, { name: "organizer", label: "Organizer" }, { name: "responsible_staff", label: "Responsible staff" }, { name: "budget", label: "Budget (MVR)", type: "number", step: "0.01", min: 0, defaultValue: "0" }, { name: "expenses", label: "Expenses (MVR)", type: "number", step: "0.01", min: 0, defaultValue: "0" }, { name: "description", label: "Description", type: "textarea", full: true }, { name: "outcomes", label: "Outcomes", type: "textarea", full: true }, { name: "is_archived", label: "Archived", type: "checkbox" }],
    renderEditExtra: (r) => <div className="space-y-5 sm:col-span-2"><Participants activity={r} /><Attachments scope="media" entityType="activities" entityId={r.id} canDelete title="Photos & documents" /></div> }} />;
  void arch; void setArch;
}
