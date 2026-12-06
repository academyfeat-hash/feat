import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trophy } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea, FormField } from "@/components/ui/form";
import { Avatar, EmptyState, PageHeader, Tabs } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import ResourcePage from "@/components/ResourcePage";
import { SignedAvatar } from "@/components/SignedImage";
import { useToast } from "@/components/ui/toast";
import { errMsg, fmtDate, titleCase } from "@/lib/utils";

type Player = { id: string; child_id: string; sport_category: string | null; position: string | null; specialization: string | null; development_goals: string | null; coach_evaluation: string | null; children: { full_name: string; photo_path: string | null; reg_no: string | null } | null };
type Assess = { id: string; assessed_on: string; kind: string; height_cm: number | null; weight_kg: number | null; rating: number | null; notes: string | null };
type Ach = { id: string; kind: string; title: string; achieved_on: string | null; description: string | null };

function Detail({ p, onBack }: { p: Player; onBack: () => void }) {
  const { user, hasRole } = useAuth(); const { toast } = useToast(); const qc = useQueryClient(); const canWrite = hasRole("academy_admin", "coach");
  const [tab, setTab] = React.useState("assess"); const [open, setOpen] = React.useState(false);
  const blankA = { kind: "skills", assessed_on: new Date().toISOString().slice(0, 10), height_cm: "", weight_kg: "", rating: "", notes: "" }; const [a, setA] = React.useState(blankA);
  const blankB = { kind: "achievement", title: "", achieved_on: "", description: "" }; const [b, setB] = React.useState(blankB);
  const { data: as } = useQuery({ queryKey: ["assess", p.id], queryFn: async () => (await supabase.from("player_assessments").select("*").eq("player_id", p.id).order("assessed_on", { ascending: false })).data as unknown as Assess[] });
  const { data: ac } = useQuery({ queryKey: ["ach", p.id], queryFn: async () => (await supabase.from("player_achievements").select("*").eq("player_id", p.id).order("achieved_on", { ascending: false })).data as unknown as Ach[] });
  async function save() {
    try {
      if (tab === "assess") { const { error } = await supabase.from("player_assessments").insert({ player_id: p.id, kind: a.kind, assessed_on: a.assessed_on, height_cm: a.height_cm ? Number(a.height_cm) : null, weight_kg: a.weight_kg ? Number(a.weight_kg) : null, rating: a.rating ? Number(a.rating) : null, notes: a.notes || null, assessed_by: user!.id }); if (error) throw error; qc.invalidateQueries({ queryKey: ["assess", p.id] }); setA(blankA); }
      else { const { error } = await supabase.from("player_achievements").insert({ player_id: p.id, kind: b.kind, title: b.title.trim(), achieved_on: b.achieved_on || null, description: b.description || null, created_by: user!.id }); if (error) throw error; qc.invalidateQueries({ queryKey: ["ach", p.id] }); setB(blankB); }
      setOpen(false); toast("Saved");
    } catch (e) { toast(errMsg(e), "error"); }
  }
  const chart = [...(as ?? [])].reverse().filter((x) => x.rating).map((x) => ({ d: x.assessed_on.slice(5), rating: x.rating }));
  return (<div><button onClick={onBack} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-navy-500 hover:underline"><ArrowLeft className="h-4 w-4" />All players</button>
    <Card className="mb-4 flex items-center gap-4 p-4"><SignedAvatar path={p.children?.photo_path} name={p.children?.full_name} size={80} /><div className="min-w-0"><h2 className="font-display text-2xl font-bold">{p.children?.full_name}</h2><p className="text-sm text-muted-foreground">{[p.sport_category, p.position, p.specialization].filter(Boolean).join(" · ") || "No sport profile yet"}</p>{p.development_goals && <p className="mt-1 text-sm">Goals: {p.development_goals}</p>}{p.coach_evaluation && <p className="text-sm text-muted-foreground">Coach: {p.coach_evaluation}</p>}</div></Card>
    <div className="mb-3 flex items-center justify-between gap-2"><Tabs value={tab} onChange={setTab} tabs={[{ value: "assess", label: "Assessments", count: as?.length }, { value: "ach", label: "Achievements", count: ac?.length }]} />{canWrite && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add</Button>}</div>
    {tab === "assess" && <div className="space-y-3">{chart.length > 1 && <Card className="p-4"><p className="mb-2 text-sm font-semibold">Rating over time</p><div className="h-48"><ResponsiveContainer><LineChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="d" fontSize={11} /><YAxis domain={[0, 10]} fontSize={11} width={28} /><Tooltip /><Line type="monotone" dataKey="rating" stroke="#F5A524" strokeWidth={2.5} dot /></LineChart></ResponsiveContainer></div></Card>}
      <Card><DataTable rows={as} rowKey={(r) => r.id} empty={<EmptyState title="No assessments yet" />} columns={[{ header: "Date", cell: (r) => fmtDate(r.assessed_on) }, { header: "Type", cell: (r) => titleCase(r.kind) }, { header: "Rating", cell: (r) => r.rating ?? "—" }, { header: "Height / weight", cell: (r) => `${r.height_cm ?? "—"} cm / ${r.weight_kg ?? "—"} kg`, hideBelow: "sm" }, { header: "Notes", cell: (r) => r.notes ?? "", hideBelow: "md" }]} /></Card></div>}
    {tab === "ach" && <Card><DataTable rows={ac} rowKey={(r) => r.id} empty={<EmptyState icon={Trophy} title="No achievements yet" />} columns={[{ header: "Title", cell: (r) => <div><p className="font-semibold">{r.title}</p><p className="text-xs text-muted-foreground">{r.description}</p></div> }, { header: "Type", cell: (r) => titleCase(r.kind) }, { header: "Date", cell: (r) => fmtDate(r.achieved_on) }]} /></Card>}
    <Dialog open={open} onClose={() => setOpen(false)} title={tab === "assess" ? "New assessment" : "New achievement"} footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={tab === "ach" && !b.title.trim()} onClick={save}>Save</Button></>}>
      {tab === "assess" ? <div className="grid gap-4 sm:grid-cols-2"><FormField label="Type"><Select value={a.kind} onChange={(e) => setA({ ...a, kind: e.target.value })}>{["physical", "skills", "performance", "evaluation"].map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</Select></FormField><FormField label="Date"><Input type="date" value={a.assessed_on} onChange={(e) => setA({ ...a, assessed_on: e.target.value })} /></FormField><FormField label="Height (cm)"><Input type="number" step="0.1" value={a.height_cm} onChange={(e) => setA({ ...a, height_cm: e.target.value })} /></FormField><FormField label="Weight (kg)"><Input type="number" step="0.1" value={a.weight_kg} onChange={(e) => setA({ ...a, weight_kg: e.target.value })} /></FormField><FormField label="Rating (1–10)"><Input type="number" min={1} max={10} value={a.rating} onChange={(e) => setA({ ...a, rating: e.target.value })} /></FormField><FormField label="Notes" className="sm:col-span-2"><Textarea value={a.notes} onChange={(e) => setA({ ...a, notes: e.target.value })} /></FormField></div>
        : <div className="grid gap-4 sm:grid-cols-2"><FormField label="Type"><Select value={b.kind} onChange={(e) => setB({ ...b, kind: e.target.value })}>{["achievement", "award", "competition"].map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</Select></FormField><FormField label="Date"><Input type="date" value={b.achieved_on} onChange={(e) => setB({ ...b, achieved_on: e.target.value })} /></FormField><FormField label="Title" required className="sm:col-span-2"><Input value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} /></FormField><FormField label="Description" className="sm:col-span-2"><Textarea value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} /></FormField></div>}
    </Dialog></div>);
}

export default function PlayersPage() {
  const [sel, setSel] = React.useState<Player | null>(null);
  if (sel) return <Detail p={sel} onBack={() => setSel(null)} />;
  return <ResourcePage<Player> cfg={{ title: "Players", noun: "Player", description: "Player development profiles, assessments and achievements", table: "players", select: "*, children(full_name,photo_path,reg_no)", orderBy: { column: "created_at", ascending: false }, onRowClick: setSel, searchText: (r) => `${r.children?.full_name} ${r.sport_category} ${r.position}`, exportName: "players", exportRow: (r) => ({ Name: r.children?.full_name ?? "", Sport: r.sport_category ?? "", Position: r.position ?? "", Specialization: r.specialization ?? "" }),
    columns: [{ header: "Player", cell: (r) => <div className="flex items-center gap-3"><Avatar name={r.children?.full_name} size={36} /><div><p className="font-semibold">{r.children?.full_name}</p><p className="text-xs text-muted-foreground">{r.children?.reg_no}</p></div></div> }, { header: "Sport", cell: (r) => r.sport_category ?? "—" }, { header: "Position", cell: (r) => r.position ?? "—", hideBelow: "sm" }, { header: "Specialization", cell: (r) => r.specialization ?? "—", hideBelow: "md" }],
    fields: [{ name: "child_id", label: "Child", type: "select", required: true, createOnly: true, optionsQuery: { table: "children", label: "full_name", eq: ["status", "active"] } }, { name: "sport_category", label: "Sport / category", placeholder: "Football U-12" }, { name: "position", label: "Position" }, { name: "specialization", label: "Specialization" }, { name: "development_goals", label: "Development goals", type: "textarea", full: true }, { name: "coach_evaluation", label: "Coach evaluation", type: "textarea", full: true }] }} />;
}
