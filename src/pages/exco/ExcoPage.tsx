import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Trash2, FileText, Upload, Users, FileDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea, FormField } from "@/components/ui/form";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, PageHeader, StatusBadge, Tabs } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import { Attachments } from "@/components/Attachments";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import ResourcePage from "@/components/ResourcePage";
import { useToast } from "@/components/ui/toast";
import { uploadFile, downloadFile, removeFile } from "@/lib/storage";
import { exportTextPdf } from "@/lib/export";
import { errMsg, fmtDate, titleCase, cn } from "@/lib/utils";

type Member = { id: string; full_name: string; position: string; phone: string | null; email: string | null; status: string; appointed_on: string | null };
type Meeting = { id: string; title: string; meeting_date: string; start_time: string | null; location: string | null; meeting_type: string };
type Action = { task: string; responsible: string; deadline: string; done: boolean };
type Minute = { id: string; meeting_id: string | null; title: string; meeting_date: string; attendees: string | null; agenda: string | null; discussion: string | null; decisions: string | null; action_items: Action[] };
const EX_STATUS = ["present", "absent", "apology", "late"] as const;
const EX_CLS: Record<string, string> = { present: "bg-success text-white", absent: "bg-destructive text-white", apology: "bg-navy-500 text-white", late: "bg-warning text-white" };

function MeetingAttendance({ meeting, onClose }: { meeting: Meeting | null; onClose: () => void }) {
  const { user } = useAuth(); const { toast } = useToast(); const qc = useQueryClient(); const [marks, setMarks] = React.useState<Record<string, string>>({}); const [busy, setBusy] = React.useState(false);
  const { data: members } = useQuery({ queryKey: ["exco-active"], enabled: !!meeting, queryFn: async () => (await supabase.from("exco_members").select("id,full_name,position").eq("status", "active").order("full_name")).data ?? [] });
  const { data: ex } = useQuery({ queryKey: ["exco-att", meeting?.id], enabled: !!meeting, queryFn: async () => (await supabase.from("exco_meeting_attendance").select("member_id,status").eq("meeting_id", meeting!.id)).data ?? [] });
  React.useEffect(() => { setMarks(Object.fromEntries((ex ?? []).map((r) => [r.member_id, r.status]))); }, [ex, meeting]);
  async function save() {
    setBusy(true);
    try { const rows = Object.entries(marks).map(([member_id, status]) => ({ meeting_id: meeting!.id, member_id, status, marked_by: user!.id })); const { error } = await supabase.from("exco_meeting_attendance").upsert(rows, { onConflict: "meeting_id,member_id" }); if (error) throw error; toast("Attendance saved"); qc.invalidateQueries({ queryKey: ["exco-att"] }); onClose(); }
    catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  const counts = EX_STATUS.map((s) => [s, Object.values(marks).filter((x) => x === s).length] as const);
  return (<Dialog open={!!meeting} onClose={onClose} title="Meeting attendance" description={meeting ? `${meeting.title} · ${fmtDate(meeting.meeting_date)}` : ""} className="sm:max-w-2xl" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save attendance</Button></>}>
    <div className="mb-3 flex flex-wrap gap-2 text-xs font-semibold">{counts.map(([s, n]) => <span key={s} className="rounded-full bg-secondary px-2.5 py-1">{titleCase(s)} {n}</span>)}<button className="ml-auto text-navy-500 hover:underline" onClick={() => setMarks(Object.fromEntries((members ?? []).map((m) => [m.id, "present"])))}>All present</button></div>
    <div className="space-y-2">{members?.map((m) => <div key={m.id} className="flex flex-col gap-2 rounded-lg bg-secondary/50 p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{m.full_name}</p><p className="text-xs text-muted-foreground">{m.position}</p></div>
      <div className="grid grid-cols-4 gap-1.5 sm:w-72">{EX_STATUS.map((s) => <button key={s} onClick={() => setMarks({ ...marks, [m.id]: s })} className={cn("press h-10 rounded-lg text-xs font-bold", marks[m.id] === s ? EX_CLS[s] : "bg-card text-muted-foreground hover:bg-navy-100")}>{titleCase(s)}</button>)}</div></div>)}
      {!members?.length && <EmptyState title="No active EXCO members" hint="Add members in the Members tab first." />}</div></Dialog>);
}

function Minutes() {
  const { user } = useAuth(); const { toast } = useToast(); const qc = useQueryClient();
  const blank = { meeting_id: "", title: "", meeting_date: "", attendees: "", agenda: "", discussion: "", decisions: "" };
  const [open, setOpen] = React.useState(false); const [row, setRow] = React.useState<Minute | null>(null); const [f, setF] = React.useState(blank); const [acts, setActs] = React.useState<Action[]>([]); const [busy, setBusy] = React.useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["minutes"], queryFn: async () => (await supabase.from("meeting_minutes").select("*").order("meeting_date", { ascending: false })).data as unknown as Minute[] });
  const { data: meetings } = useQuery({ queryKey: ["meetings-opt"], queryFn: async () => (await supabase.from("exco_meetings").select("id,title,meeting_date").order("meeting_date", { ascending: false })).data ?? [] });
  function start(m: Minute | null) { setRow(m); setF(m ? { meeting_id: m.meeting_id ?? "", title: m.title, meeting_date: m.meeting_date, attendees: m.attendees ?? "", agenda: m.agenda ?? "", discussion: m.discussion ?? "", decisions: m.decisions ?? "" } : blank); setActs(m?.action_items ?? []); setOpen(true); }
  async function pickMeeting(id: string) {
    const mt = meetings?.find((x) => x.id === id); setF((s) => ({ ...s, meeting_id: id, title: s.title || (mt ? `Minutes — ${mt.title}` : s.title), meeting_date: mt?.meeting_date ?? s.meeting_date }));
    if (id) { const { data: a } = await supabase.from("exco_meeting_attendance").select("status, exco_members(full_name)").eq("meeting_id", id); const present = (a ?? []).filter((x) => x.status === "present" || x.status === "late").map((x) => (x.exco_members as unknown as { full_name: string }).full_name); if (present.length && !f.attendees) setF((s) => ({ ...s, attendees: present.join(", ") })); }
  }
  async function save() {
    setBusy(true);
    try {
      const payload = { meeting_id: f.meeting_id || null, title: f.title.trim(), meeting_date: f.meeting_date, attendees: f.attendees || null, agenda: f.agenda || null, discussion: f.discussion || null, decisions: f.decisions || null, action_items: acts.filter((a) => a.task.trim()) };
      if (row) { const { error } = await supabase.from("meeting_minutes").update(payload).eq("id", row.id); if (error) throw error; } else { const { error } = await supabase.from("meeting_minutes").insert({ ...payload, created_by: user!.id }); if (error) throw error; }
      toast("Minutes saved"); qc.invalidateQueries({ queryKey: ["minutes"] }); setOpen(false);
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  const pdf = (m: Minute) => exportTextPdf(`minutes-${m.meeting_date}`, m.title, [{ heading: "Attendees", body: m.attendees ?? "" }, { heading: "Agenda", body: m.agenda ?? "" }, { heading: "Discussion", body: m.discussion ?? "" }, { heading: "Decisions made", body: m.decisions ?? "" }, { heading: "Action items", body: (m.action_items ?? []).map((a, i) => `${i + 1}. ${a.task} — ${a.responsible || "unassigned"}${a.deadline ? `, due ${fmtDate(a.deadline)}` : ""}${a.done ? " (done)" : ""}`).join("\n") }], `Meeting date: ${fmtDate(m.meeting_date)}  ·  CONFIDENTIAL — EXCO`);
  return (<div className="space-y-3"><div className="flex justify-end"><Button onClick={() => start(null)}><Plus className="h-4 w-4" />New minutes</Button></div>
    <Card><DataTable loading={isLoading} rows={data} rowKey={(r) => r.id} onRowClick={start} empty={<EmptyState icon={FileText} title="No minutes yet" />} columns={[{ header: "Minutes", cell: (r) => <div><p className="font-semibold">{r.title}</p><p className="text-xs text-muted-foreground">{fmtDate(r.meeting_date)}</p></div> }, { header: "Action items", cell: (r) => `${(r.action_items ?? []).filter((a) => a.done).length}/${(r.action_items ?? []).length} done`, hideBelow: "sm" }, { header: "", cell: (r) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); pdf(r); }}><FileDown className="h-4 w-4" />PDF</Button> }]} /></Card>
    <Dialog open={open} onClose={() => setOpen(false)} title={row ? "Edit minutes" : "New meeting minutes"} className="sm:max-w-3xl" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>{row && <Button variant="secondary" onClick={() => pdf(row)}><FileDown className="h-4 w-4" />PDF</Button>}<Button loading={busy} disabled={!f.title.trim() || !f.meeting_date} onClick={save}>Save minutes</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2"><FormField label="Linked meeting"><Select value={f.meeting_id} onChange={(e) => pickMeeting(e.target.value)}><option value="">— None —</option>{meetings?.map((m) => <option key={m.id} value={m.id}>{fmtDate(m.meeting_date)} · {m.title}</option>)}</Select></FormField>
        <FormField label="Meeting date" required><Input type="date" value={f.meeting_date} onChange={(e) => setF({ ...f, meeting_date: e.target.value })} /></FormField>
        <FormField label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></FormField>
        <FormField label="Attendees" className="sm:col-span-2" hint="Filled from the attendance register when you pick a meeting"><Textarea value={f.attendees} onChange={(e) => setF({ ...f, attendees: e.target.value })} /></FormField>
        <FormField label="Agenda" className="sm:col-span-2"><Textarea value={f.agenda} onChange={(e) => setF({ ...f, agenda: e.target.value })} /></FormField>
        <FormField label="Discussion points" className="sm:col-span-2"><Textarea className="min-h-32" value={f.discussion} onChange={(e) => setF({ ...f, discussion: e.target.value })} /></FormField>
        <FormField label="Decisions made" className="sm:col-span-2"><Textarea value={f.decisions} onChange={(e) => setF({ ...f, decisions: e.target.value })} /></FormField>
        <div className="space-y-2 sm:col-span-2"><div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Action items</p><Button size="sm" variant="secondary" onClick={() => setActs([...acts, { task: "", responsible: "", deadline: "", done: false }])}><Plus className="h-3.5 w-3.5" />Add</Button></div>
          {acts.map((a, i) => <div key={i} className="grid gap-2 rounded-lg bg-secondary/50 p-2.5 sm:grid-cols-[1fr_10rem_9rem_auto_auto]"><Input placeholder="Task" value={a.task} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, task: e.target.value } : x)))} /><Input placeholder="Responsible" value={a.responsible} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, responsible: e.target.value } : x)))} /><Input type="date" value={a.deadline} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, deadline: e.target.value } : x)))} /><label className="flex items-center gap-1.5 text-xs font-semibold"><input type="checkbox" checked={a.done} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />Done</label><button aria-label="Remove" onClick={() => setActs(acts.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" /></button></div>)}</div>
        {row && <div className="sm:col-span-2"><Attachments scope="exco" entityType="meeting_minutes" entityId={row.id} canDelete title="Supporting documents" /></div>}
        {!row && <p className="text-xs text-muted-foreground sm:col-span-2">Save the minutes first, then reopen them to attach supporting documents.</p>}
      </div></Dialog></div>);
}

type Doc = { id: string; title: string; category: string; description: string | null; file_path: string; file_name: string | null; created_at: string };
function Documents() {
  const { user } = useAuth(); const { toast } = useToast(); const qc = useQueryClient();
  const [q, setQ] = React.useState(""); const [cat, setCat] = React.useState(""); const [open, setOpen] = React.useState(false); const [f, setF] = React.useState({ title: "", category: "General", description: "" }); const [file, setFile] = React.useState<File | null>(null); const [busy, setBusy] = React.useState(false); const [del, setDel] = React.useState<Doc | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["exco-docs"], queryFn: async () => (await supabase.from("exco_documents").select("*").order("created_at", { ascending: false })).data as unknown as Doc[] });
  const cats = Array.from(new Set(["General", "Minutes", "Constitution", "Reports", "Financial", "Correspondence", ...(data ?? []).map((d) => d.category)]));
  const rows = (data ?? []).filter((d) => (!cat || d.category === cat) && (!q || `${d.title} ${d.description} ${d.file_name}`.toLowerCase().includes(q.toLowerCase())));
  async function upload() {
    if (!file) return; setBusy(true);
    try { const path = await uploadFile("exco-documents", f.category.replace(/\W+/g, "_"), file, 25); const { error } = await supabase.from("exco_documents").insert({ title: f.title.trim() || file.name, category: f.category.trim() || "General", description: f.description || null, file_path: path, file_name: file.name, uploaded_by: user!.id }); if (error) { await removeFile("exco-documents", path).catch(() => {}); throw error; }
      toast("Document uploaded"); qc.invalidateQueries({ queryKey: ["exco-docs"] }); setOpen(false); setFile(null); setF({ title: "", category: "General", description: "" }); } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  return (<div className="space-y-3"><Card className="flex flex-wrap items-center gap-2 p-3"><Input className="min-w-48 flex-1" placeholder="Search documents…" value={q} onChange={(e) => setQ(e.target.value)} /><Select className="w-44" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</Select><Button onClick={() => setOpen(true)}><Upload className="h-4 w-4" />Upload</Button></Card>
    <Card><DataTable loading={isLoading} rows={rows} rowKey={(r) => r.id} empty={<EmptyState icon={FileText} title="No documents" hint="Upload EXCO documents, previous minutes and reports." />} columns={[{ header: "Document", cell: (r) => <div className="flex items-center gap-3"><FileText className="h-5 w-5 shrink-0 text-navy-500" /><div className="min-w-0"><p className="truncate font-semibold">{r.title}</p><p className="truncate text-xs text-muted-foreground">{r.file_name}</p></div></div> }, { header: "Category", cell: (r) => r.category, hideBelow: "sm" }, { header: "Uploaded", cell: (r) => fmtDate(r.created_at), hideBelow: "md" }, { header: "", cell: (r) => <div className="flex justify-end gap-1"><Button size="sm" variant="secondary" onClick={() => downloadFile("exco-documents", r.file_path, r.file_name ?? undefined).catch((e) => toast(errMsg(e), "error"))}><Download className="h-4 w-4" />Download</Button><Button size="sm" variant="ghost" aria-label="Delete" onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></Button></div> }]} /></Card>
    <Dialog open={open} onClose={() => setOpen(false)} title="Upload document" className="sm:max-w-md" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} disabled={!file} onClick={upload}>Upload</Button></>}><div className="space-y-4"><FormField label="File" required><Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></FormField><FormField label="Title"><Input value={f.title} placeholder={file?.name} onChange={(e) => setF({ ...f, title: e.target.value })} /></FormField><FormField label="Category"><Input list="exco-cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /><datalist id="exco-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></FormField><FormField label="Description"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></FormField></div></Dialog>
    <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete this document?" message={del?.title} destructive confirmLabel="Delete" onConfirm={async () => { try { const { error } = await supabase.from("exco_documents").delete().eq("id", del!.id); if (error) throw error; await removeFile("exco-documents", del!.file_path).catch(() => {}); toast("Document deleted"); qc.invalidateQueries({ queryKey: ["exco-docs"] }); } catch (e) { toast(errMsg(e), "error"); throw e; } }} /></div>);
}

export default function ExcoPage() {
  const [tab, setTab] = React.useState("meetings"); const [att, setAtt] = React.useState<Meeting | null>(null);
  return (<div><PageHeader title="EXCO" description="Confidential — members, meetings, minutes and documents" />
    <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "meetings", label: "Meetings & attendance" }, { value: "minutes", label: "Minutes" }, { value: "documents", label: "Documents" }, { value: "members", label: "Members" }]} /></div>
    {tab === "members" && <ResourcePage<Member> cfg={{ embedded: true, title: "EXCO members", noun: "Member", table: "exco_members", orderBy: { column: "full_name" }, searchText: (r) => `${r.full_name} ${r.position}`, exportName: "exco-members", exportRow: (r) => ({ Name: r.full_name, Position: r.position, Phone: r.phone ?? "", Email: r.email ?? "", Status: r.status, Appointed: fmtDate(r.appointed_on) }),
      columns: [{ header: "Member", cell: (r) => <div><p className="font-semibold">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.position}</p></div> }, { header: "Contact", cell: (r) => <div><p>{r.phone ?? "—"}</p><p className="text-xs text-muted-foreground">{r.email}</p></div>, hideBelow: "sm" }, { header: "Appointed", cell: (r) => fmtDate(r.appointed_on), hideBelow: "md" }, { header: "Status", cell: (r) => <StatusBadge status={r.status} /> }],
      fields: [{ name: "full_name", label: "Full name", required: true }, { name: "position", label: "Position", required: true, placeholder: "Chairperson, Secretary…" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "E-mail", type: "email" }, { name: "appointed_on", label: "Appointment date", type: "date" }, { name: "status", label: "Status", type: "select", required: true, defaultValue: "active", options: [{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }, { value: "resigned", label: "Resigned" }] }],
      emptyHint: "To give a member a login, create a user with the EXCO Member role in Settings." }} />}
    {tab === "meetings" && <><ResourcePage<Meeting> cfg={{ embedded: true, title: "Meetings", noun: "Meeting", table: "exco_meetings", orderBy: { column: "meeting_date", ascending: false }, createdByField: "created_by", searchText: (r) => `${r.title} ${r.location}`,
      columns: [{ header: "Meeting", cell: (r) => <div><p className="font-semibold">{r.title}</p><p className="text-xs text-muted-foreground">{titleCase(r.meeting_type)}</p></div> }, { header: "Date", cell: (r) => fmtDate(r.meeting_date), className: "whitespace-nowrap" }, { header: "Location", cell: (r) => r.location ?? "—", hideBelow: "md" }],
      rowActions: (r) => <Button size="sm" variant="secondary" onClick={() => setAtt(r)}><Users className="h-3.5 w-3.5" />Attendance</Button>,
      fields: [{ name: "title", label: "Meeting title", required: true, full: true }, { name: "meeting_date", label: "Date", type: "date", required: true }, { name: "start_time", label: "Time", type: "time" }, { name: "location", label: "Location" }, { name: "meeting_type", label: "Meeting type", type: "select", required: true, defaultValue: "regular", options: [{ value: "regular", label: "Regular" }, { value: "special", label: "Special" }, { value: "emergency", label: "Emergency" }, { value: "agm", label: "AGM" }] }, { name: "notes", label: "Notes", type: "textarea" }] }} /><MeetingAttendance meeting={att} onClose={() => setAtt(null)} /></>}
    {tab === "minutes" && <Minutes />}{tab === "documents" && <Documents />}</div>);
}
