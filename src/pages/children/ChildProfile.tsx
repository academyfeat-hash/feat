import * as React from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Phone, Mail, MapPin, UserPlus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Tabs, StatusBadge, Skeleton, EmptyState } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import { SignedAvatar } from "@/components/SignedImage";
import { useToast } from "@/components/ui/toast";
import { ChildForm } from "./ChildForm";
import { age, errMsg, fmtDate, fmtMVR, fmtMonth, pct } from "@/lib/utils";
import type { Child } from "@/types";

type Full = Child & { training_groups: { name: string } | null; coaches: { full_name: string } | null };

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-0.5 text-sm font-medium">{children || "—"}</p></div>;
}

function LinksPanel({ childId }: { childId: string }) {
  const qc = useQueryClient(); const { toast } = useToast(); const [pa, setPa] = React.useState(""); const [co, setCo] = React.useState("");
  const { data: parents } = useQuery({ queryKey: ["child-parents", childId], queryFn: async () => (await supabase.from("parent_children").select("id,relationship,parents(id,full_name,phone,email)").eq("child_id", childId)).data ?? [] });
  const { data: allParents } = useQuery({ queryKey: ["all-parents"], queryFn: async () => (await supabase.from("parents").select("id,full_name,phone").order("full_name")).data ?? [] });
  const { data: coaches } = useQuery({ queryKey: ["child-coaches", childId], queryFn: async () => (await supabase.from("coach_children").select("id,coaches(id,full_name)").eq("child_id", childId)).data ?? [] });
  const { data: allCoaches } = useQuery({ queryKey: ["coaches-opt-all"], queryFn: async () => (await supabase.from("coaches").select("id,full_name").order("full_name")).data ?? [] });
  const run = useMutation({ mutationFn: async (fn: () => PromiseLike<{ error: unknown }>) => { const { error } = await fn(); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["child-parents", childId] }); qc.invalidateQueries({ queryKey: ["child-coaches", childId] }); toast("Saved"); }, onError: (e) => toast(errMsg(e), "error") });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card><CardHeader><CardTitle>Parent accounts</CardTitle></CardHeader><CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Linked parents can sign in and see only this child's profile, attendance and fees. Create parent logins in Settings → Users.</p>
        {parents?.map((p) => { const pp = p.parents as unknown as { id: string; full_name: string; phone: string | null }; return <div key={p.id} className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2 text-sm"><span><b>{pp.full_name}</b> <span className="text-muted-foreground">{pp.phone}</span></span><button aria-label="Unlink" onClick={() => run.mutate(() => supabase.from("parent_children").delete().eq("id", p.id))}><X className="h-4 w-4 text-muted-foreground hover:text-destructive" /></button></div>; })}
        {!parents?.length && <p className="text-sm text-muted-foreground">No parent account linked.</p>}
        <div className="flex gap-2"><Select value={pa} onChange={(e) => setPa(e.target.value)}><option value="">Link a parent…</option>{allParents?.filter((x) => !parents?.some((p) => (p.parents as unknown as { id: string }).id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</Select>
          <Button disabled={!pa} onClick={() => run.mutate(async () => { const r = await supabase.from("parent_children").insert({ parent_id: pa, child_id: childId }); setPa(""); return r; })}><UserPlus className="h-4 w-4" /></Button></div>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Additional coaches</CardTitle></CardHeader><CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">The main coach is set on the child's record. Add extra coaches who may mark and view this child.</p>
        {coaches?.map((c) => { const cc = c.coaches as unknown as { full_name: string }; return <div key={c.id} className="flex items-center justify-between rounded-lg bg-secondary/60 px-3 py-2 text-sm"><b>{cc.full_name}</b><button aria-label="Remove" onClick={() => run.mutate(() => supabase.from("coach_children").delete().eq("id", c.id))}><X className="h-4 w-4 text-muted-foreground hover:text-destructive" /></button></div>; })}
        <div className="flex gap-2"><Select value={co} onChange={(e) => setCo(e.target.value)}><option value="">Add a coach…</option>{allCoaches?.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</Select>
          <Button disabled={!co} onClick={() => run.mutate(async () => { const r = await supabase.from("coach_children").insert({ coach_id: co, child_id: childId }); setCo(""); return r; })}><UserPlus className="h-4 w-4" /></Button></div>
      </CardContent></Card>
    </div>
  );
}

export default function ChildProfile() {
  const { id } = useParams(); const { roles } = useAuth(); const isAdmin = roles.includes("super_admin") || roles.includes("academy_admin");
  const canSeeFees = isAdmin || roles.includes("finance_officer") || roles.includes("parent");
  const [tab, setTab] = React.useState("overview"); const [edit, setEdit] = React.useState(false);
  const { data: c, isLoading } = useQuery({ queryKey: ["child", id], queryFn: async () => {
    const { data, error } = await supabase.from("children").select("*, training_groups(name), coaches!children_assigned_coach_id_fkey(full_name)").eq("id", id!).maybeSingle(); if (error) throw error; return data as unknown as Full | null;
  } });
  const { data: att } = useQuery({ queryKey: ["child-att", id], enabled: tab === "attendance", queryFn: async () => (await supabase.from("children_attendance").select("id,status,note,marked_at,training_sessions(session_date,training_groups(name))").eq("child_id", id!).order("marked_at", { ascending: false }).limit(200)).data ?? [] });
  const { data: pr } = useQuery({ queryKey: ["child-prayer", id], enabled: tab === "prayer", queryFn: async () => (await supabase.from("prayer_attendance").select("id,status,prayer_date,prayer_categories(name)").eq("child_id", id!).order("prayer_date", { ascending: false }).limit(300)).data ?? [] });
  const { data: fees } = useQuery({ queryKey: ["child-fees", id], enabled: tab === "fees" && canSeeFees, queryFn: async () => (await supabase.from("v_monthly_fees").select("*").eq("child_id", id!).order("fee_month", { ascending: false })).data ?? [] });

  if (isLoading) return <Skeleton className="h-64" />;
  if (!c) return <Card><EmptyState title="Child not found" hint="It may not exist, or you may not have access." action={<Link to="/children"><Button variant="outline">Back to children</Button></Link>} /></Card>;
  const attPresent = (att ?? []).filter((a) => a.status === "present" || a.status === "late").length; const prPresent = (pr ?? []).filter((a) => a.status === "present" || a.status === "late").length;
  const sess = (a: unknown) => (a as { training_sessions: { session_date: string; training_groups: { name: string } | null } }).training_sessions;
  return (
    <div className="space-y-5">
      <Link to="/children" className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-500 hover:underline"><ArrowLeft className="h-4 w-4" />Children</Link>
      <Card><CardContent className="flex flex-wrap items-center gap-5">
        <SignedAvatar path={c.photo_path} name={c.full_name} size={88} />
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h1 className="font-display text-3xl font-bold uppercase text-primary">{c.full_name}</h1><StatusBadge status={c.status} /></div>
          <p className="text-sm text-muted-foreground">{c.reg_no} · {age(c.date_of_birth)} yrs · {c.gender === "male" ? "Male" : "Female"} · {c.training_groups?.name ?? "No group"}{c.coaches ? ` · Coach ${c.coaches.full_name}` : ""}</p></div>
        {isAdmin && <Button variant="outline" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />Edit</Button>}
      </CardContent></Card>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "overview", label: "Overview" }, { value: "attendance", label: "Practice" }, { value: "prayer", label: "Prayer" }, ...(canSeeFees ? [{ value: "fees", label: "Fees" }] : []), ...(isAdmin ? [{ value: "links", label: "Parents & coaches" }] : [])]} />
      {tab === "overview" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card><CardHeader><CardTitle>Profile</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-4">
            <Info label="Date of birth">{fmtDate(c.date_of_birth)}</Info><Info label="Registered">{fmtDate(c.registration_date)}</Info><Info label="Sport">{c.sport_category}</Info><Info label="Group">{c.training_groups?.name}</Info>
            <div className="col-span-2"><Info label="Island / address">{c.address && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{c.address}</span>}</Info></div>
            <div className="col-span-2"><Info label="Notes">{c.notes}</Info></div></CardContent></Card>
          <Card><CardHeader><CardTitle>Contacts</CardTitle></CardHeader><CardContent className="space-y-4">
            <Info label="Parent / guardian">{c.guardian_name}</Info>
            <Info label="Phone"><a className="inline-flex items-center gap-1.5 text-navy-500 hover:underline" href={`tel:${c.guardian_phone}`}><Phone className="h-3.5 w-3.5" />{c.guardian_phone}</a></Info>
            <Info label="E-mail">{c.guardian_email && <a className="inline-flex items-center gap-1.5 text-navy-500 hover:underline" href={`mailto:${c.guardian_email}`}><Mail className="h-3.5 w-3.5" />{c.guardian_email}</a>}</Info>
            <Info label="Emergency contact">{c.emergency_contact_name ? `${c.emergency_contact_name} · ${c.emergency_contact_phone ?? ""}` : ""}</Info></CardContent></Card>
        </div>)}
      {tab === "attendance" && (<Card><CardHeader><CardTitle>Practice attendance</CardTitle><span className="tnum text-sm font-semibold">{att?.length ? `${pct(attPresent, att.length)}% attended (${attPresent}/${att.length})` : ""}</span></CardHeader>
        <DataTable rows={att} rowKey={(r) => r.id} empty={<EmptyState title="No attendance recorded yet" />} columns={[{ header: "Date", cell: (r) => fmtDate(sess(r).session_date, "EEE dd MMM yyyy") }, { header: "Group", cell: (r) => sess(r).training_groups?.name, hideBelow: "sm" }, { header: "Status", cell: (r) => <StatusBadge status={r.status} /> }, { header: "Note", cell: (r) => r.note, hideBelow: "md" }]} /></Card>)}
      {tab === "prayer" && (<Card><CardHeader><CardTitle>Prayer attendance</CardTitle><span className="tnum text-sm font-semibold">{pr?.length ? `${pct(prPresent, pr.length)}% (${prPresent}/${pr.length})` : ""}</span></CardHeader>
        <DataTable rows={pr} rowKey={(r) => r.id} empty={<EmptyState title="No prayer attendance recorded yet" />} columns={[{ header: "Date", cell: (r) => fmtDate(r.prayer_date, "EEE dd MMM yyyy") }, { header: "Prayer", cell: (r) => (r.prayer_categories as unknown as { name: string })?.name }, { header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} /></Card>)}
      {tab === "fees" && (<Card><CardHeader><CardTitle>Monthly fees</CardTitle><Link to={`/fees?child=${c.id}`} className="text-xs font-semibold text-navy-500 hover:underline">Payments & receipts</Link></CardHeader>
        <DataTable rows={fees} rowKey={(r) => r.id} empty={<EmptyState title="No fee records yet" />} columns={[{ header: "Month", cell: (r) => fmtMonth((r.fee_month as string).slice(0, 7)) }, { header: "Due", cell: (r) => fmtMVR(r.amount_due), align: "right" }, { header: "Paid", cell: (r) => fmtMVR(r.amount_paid), align: "right" }, { header: "Balance", cell: (r) => fmtMVR(r.balance), align: "right" }, { header: "Status", cell: (r) => <StatusBadge status={r.effective_status} /> }]} /></Card>)}
      {tab === "links" && isAdmin && <LinksPanel childId={c.id} />}
      <ChildForm open={edit} onClose={() => setEdit(false)} child={c} />
    </div>
  );
}
