import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Save, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input, Select, FormField } from "@/components/ui/form";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge, PageHeader, StatusBadge, Tabs } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import { useToast } from "@/components/ui/toast";
import { ROLE_LABELS, type AppRole, type Profile } from "@/types";
import { errMsg, fmtDateTime } from "@/lib/utils";

const ALL_ROLES = Object.keys(ROLE_LABELS) as AppRole[];

function RolePicker({ value, onChange }: { value: AppRole[]; onChange: (r: AppRole[]) => void }) {
  return <div className="grid gap-2 sm:grid-cols-2">{ALL_ROLES.map((r) => (
    <label key={r} className="flex items-center gap-2.5 rounded-lg bg-secondary/60 px-3 py-2.5 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))} />{ROLE_LABELS[r]}</label>))}</div>;
}

function CreateUser({ open, onClose, parentOnly = false }: { open: boolean; onClose: () => void; parentOnly?: boolean }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const [f, setF] = React.useState({ full_name: "", email: "", phone: "", password: "" }); const [roles, setRoles] = React.useState<AppRole[]>([]); const [kids, setKids] = React.useState<string[]>([]); const [busy, setBusy] = React.useState(false);
  const { data: children } = useQuery({ queryKey: ["children-min"], enabled: open && roles.includes("parent"), queryFn: async () => (await supabase.from("children").select("id,full_name,reg_no").order("full_name")).data ?? [] });
  React.useEffect(() => { if (open) { setF({ full_name: "", email: "", phone: "", password: "" }); setRoles(parentOnly ? ["parent"] : []); setKids([]); } }, [open, parentOnly]);
  async function submit() {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-create-user", { body: { ...f, roles, child_ids: kids } });
      if (error) { let m = error.message; try { const b = await (error as unknown as { context: Response }).context.json(); m = b.error ?? m; } catch { /* ignore */ } throw new Error(m); }
      if (data?.error) throw new Error(data.error);
      toast("User created"); qc.invalidateQueries({ queryKey: ["users"] }); qc.invalidateQueries({ queryKey: ["coaches"] }); qc.invalidateQueries({ queryKey: ["all-parents"] }); onClose();
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  const ok = f.full_name.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email) && f.password.length >= 8 && roles.length > 0;
  return (
    <Dialog open={open} onClose={onClose} title={parentOnly ? "Add parent" : "Create user"} description="Creates a login. Share the e-mail and temporary password with the person; they can change it from My Account." className="sm:max-w-2xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!ok} onClick={submit}>Create user</Button></>}>
      <div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Full name" required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></FormField>
        <FormField label="Phone"><Input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></FormField>
        <FormField label="E-mail" required><Input type="email" autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></FormField>
        <FormField label="Temporary password" required hint="At least 8 characters"><Input type="text" autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></FormField></div>
        {!parentOnly && <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Roles *</p><RolePicker value={roles} onChange={setRoles} /></div>}
        {roles.includes("parent") && <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Link children to this parent</p>
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-secondary/40 p-2">{children?.map((c) => <label key={c.id} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-secondary"><input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={kids.includes(c.id)} onChange={(e) => setKids(e.target.checked ? [...kids, c.id] : kids.filter((x) => x !== c.id))} />{c.full_name} <span className="text-xs text-muted-foreground">{c.reg_no}</span></label>)}{!children?.length && <p className="p-2 text-sm text-muted-foreground">No children registered yet.</p>}</div></div>}
      </div>
    </Dialog>
  );
}

type UserRow = Profile & { user_roles: { role: AppRole }[] };
function Users() {
  const { roles: myRoles, user } = useAuth(); const isSuper = myRoles.includes("super_admin"); const qc = useQueryClient(); const { toast } = useToast();
  const [create, setCreate] = React.useState(false); const [edit, setEdit] = React.useState<UserRow | null>(null); const [sel, setSel] = React.useState<AppRole[]>([]); const [active, setActive] = React.useState(true); const [busy, setBusy] = React.useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["users"], queryFn: async () => { const { data, error } = await supabase.from("profiles").select("*, user_roles!user_roles_user_id_fkey(role)").order("full_name"); if (error) throw error; return data as unknown as UserRow[]; } });
  async function save() {
    if (!edit) return; setBusy(true);
    try {
      const cur = edit.user_roles.map((r) => r.role); const add = sel.filter((r) => !cur.includes(r)); const rem = cur.filter((r) => !sel.includes(r));
      if (edit.id === user?.id && rem.includes("super_admin")) throw new Error("You can't remove your own Super Administrator role.");
      if (edit.id === user?.id && !active) throw new Error("You can't deactivate your own account.");
      if (rem.length) { const { error } = await supabase.from("user_roles").delete().eq("user_id", edit.id).in("role", rem); if (error) throw error; }
      if (add.length) { const { error } = await supabase.from("user_roles").insert(add.map((role) => ({ user_id: edit.id, role, granted_by: user!.id }))); if (error) throw error; }
      if (active !== edit.is_active) { const { error } = await supabase.from("profiles").update({ is_active: active }).eq("id", edit.id); if (error) throw error; }
      // make sure the linked people-records exist for newly granted roles
      const base = { profile_id: edit.id, full_name: edit.full_name, phone: edit.phone, email: edit.email };
      if (add.includes("coach")) await supabase.from("coaches").upsert(base, { onConflict: "profile_id" });
      if (add.includes("parent")) await supabase.from("parents").upsert(base, { onConflict: "profile_id" });
      if (add.includes("exco_member")) { const { data: ex } = await supabase.from("exco_members").select("id").eq("profile_id", edit.id).maybeSingle(); if (!ex) await supabase.from("exco_members").insert({ ...base, position: "Member" }); }
      toast("User updated"); qc.invalidateQueries({ queryKey: ["users"] }); setEdit(null);
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">{isSuper ? <span /> : <p className="text-sm text-muted-foreground">You can add parent accounts. Staff accounts and roles are managed by a Super Administrator.</p>}<Button onClick={() => setCreate(true)}><UserPlus className="h-4 w-4" />{isSuper ? "Create user" : "Add parent"}</Button></div>
      <Card><DataTable loading={isLoading} rows={data} rowKey={(r) => r.id} onRowClick={isSuper ? (r) => { setEdit(r); setSel(r.user_roles.map((x) => x.role)); setActive(r.is_active); } : undefined}
        columns={[{ header: "User", cell: (r) => <div><p className="font-semibold">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.email}</p></div> }, { header: "Roles", cell: (r) => <div className="flex flex-wrap gap-1">{r.user_roles.length ? r.user_roles.map((x) => <Badge key={x.role} tone="blue">{ROLE_LABELS[x.role]}</Badge>) : <Badge tone="amber">No role</Badge>}</div> }, { header: "Phone", cell: (r) => r.phone ?? "—", hideBelow: "md" }, { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} /> }]} /></Card>
      <CreateUser open={create} onClose={() => setCreate(false)} parentOnly={!isSuper} />
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit?.full_name ?? ""} description={edit?.email ?? ""} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
        <div className="space-y-4"><RolePicker value={sel} onChange={setSel} /><label className="flex items-center gap-2.5 text-sm font-medium"><input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={active} onChange={(e) => setActive(e.target.checked)} />Account active (untick to block sign-in access)</label></div>
      </Dialog>
    </div>
  );
}

const SETTING_FIELDS = [
  { key: "timezone", label: "Time zone (IANA)", hint: "Used for “today”, punch times and lateness. Default Indian/Maldives" },
  { key: "coach_shift_start", label: "Coach shift start (HH:MM)", type: "time" }, { key: "coach_shift_end", label: "Coach shift end (HH:MM)", type: "time" },
  { key: "late_grace_minutes", label: "Late grace (minutes)", type: "number" }, { key: "early_departure_grace_minutes", label: "Early-departure grace (minutes)", type: "number" },
  { key: "fee_due_day", label: "Monthly fee due day (1–28)", type: "number" }, { key: "edit_window_days", label: "Attendance edit window (days)", type: "number", hint: "How long coaches / the Imam may still edit past attendance" },
];
function AcademySettings() {
  const { roles } = useAuth(); const isSuper = roles.includes("super_admin"); const qc = useQueryClient(); const { toast } = useToast();
  const { data } = useQuery({ queryKey: ["settings-raw"], queryFn: async () => Object.fromEntries(((await supabase.from("academy_settings").select("key,value")).data ?? []).map((r) => [r.key, String(r.value ?? "")])) });
  const [v, setV] = React.useState<Record<string, string>>({}); React.useEffect(() => { if (data) setV(data); }, [data]);
  const save = useMutation({ mutationFn: async () => {
    try { new Intl.DateTimeFormat("en", { timeZone: v.timezone }); } catch { throw new Error("Unknown time zone"); }
    const rows = SETTING_FIELDS.map((f) => ({ key: f.key, value: v[f.key] ?? "" })); const { error } = await supabase.from("academy_settings").upsert(rows, { onConflict: "key" }); if (error) throw error; },
    onSuccess: () => { toast("Settings saved"); qc.invalidateQueries({ queryKey: ["settings"] }); }, onError: (e) => toast(errMsg(e), "error") });
  return (<Card><CardContent className="space-y-4"><div className="grid gap-4 sm:grid-cols-2">{SETTING_FIELDS.map((f) => <FormField key={f.key} label={f.label} hint={f.hint}><Input type={f.type ?? "text"} disabled={!isSuper} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} /></FormField>)}<FormField label="Currency"><Input disabled value="MVR — Maldivian Rufiyaa" /></FormField></div>
    {isSuper && <Button loading={save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" />Save settings</Button>}</CardContent></Card>);
}

function PrayerSettings() {
  const qc = useQueryClient(); const { toast } = useToast(); const [name, setName] = React.useState("");
  const { data } = useQuery({ queryKey: ["prayers", false], queryFn: async () => (await supabase.from("prayer_categories").select("*").order("sort_order")).data ?? [] });
  const toggle = async (id: string, on: boolean) => { const { error } = await supabase.from("prayer_categories").update({ is_enabled: on }).eq("id", id); if (error) toast(errMsg(error), "error"); else { qc.invalidateQueries({ queryKey: ["prayers"] }); } };
  const add = async () => { const code = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_"); if (!code) return; const { error } = await supabase.from("prayer_categories").insert({ code, name: name.trim(), sort_order: (data?.length ?? 0) + 1 }); if (error) toast(errMsg(error), "error"); else { setName(""); qc.invalidateQueries({ queryKey: ["prayers"] }); } };
  return (<Card><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">Only enabled prayer sessions appear when the Imam marks attendance.</p>
    {data?.map((p) => <label key={p.id} className="flex items-center justify-between rounded-lg bg-secondary/60 px-4 py-3 text-sm font-semibold">{p.name}<input type="checkbox" className="h-5 w-5 accent-[hsl(var(--primary))]" checked={p.is_enabled} onChange={(e) => toggle(p.id, e.target.checked)} /></label>)}
    <div className="flex gap-2"><Input placeholder="Add another session (e.g. Jumuah)" value={name} onChange={(e) => setName(e.target.value)} /><Button onClick={add} disabled={!name.trim()}><Plus className="h-4 w-4" />Add</Button></div></CardContent></Card>);
}

function AuditLog() {
  const [table, setTable] = React.useState("");
  const { data, isLoading } = useQuery({ queryKey: ["audit", table], queryFn: async () => {
    let q = supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200); if (table) q = q.eq("table_name", table); const { data } = await q;
    const ids = Array.from(new Set((data ?? []).map((a) => a.actor_id).filter(Boolean))); const { data: p } = await supabase.from("profiles").select("id,full_name").in("id", ids as string[]);
    const names = Object.fromEntries((p ?? []).map((x) => [x.id, x.full_name])); return (data ?? []).map((a) => ({ ...a, actor: a.actor_id ? names[a.actor_id] ?? a.actor_id : "system" }));
  } });
  return (<div className="space-y-3"><Select className="max-w-xs" value={table} onChange={(e) => setTable(e.target.value)}><option value="">All tables</option>{["children", "children_attendance", "coach_attendance", "prayer_attendance", "fee_payments", "monthly_fees", "finance_transactions", "user_roles", "profiles", "sponsorships", "academy_settings"].map((t) => <option key={t} value={t}>{t}</option>)}</Select>
    <Card><DataTable loading={isLoading} rows={data} rowKey={(r) => String(r.id)} columns={[{ header: "When", cell: (r) => fmtDateTime(r.created_at), className: "tnum whitespace-nowrap" }, { header: "Who", cell: (r) => r.actor }, { header: "Action", cell: (r) => <Badge tone={r.action === "DELETE" ? "red" : r.action === "INSERT" ? "green" : "blue"}>{r.action}</Badge> }, { header: "Table", cell: (r) => r.table_name }, { header: "Record", cell: (r) => <span className="text-xs text-muted-foreground">{String(r.record_id ?? "").slice(0, 8)}</span>, hideBelow: "md" }]} /></Card></div>);
}

export default function SettingsPage() {
  const [tab, setTab] = React.useState("users");
  return (<div><PageHeader title="Settings & Users" description="Accounts, roles, academy rules and audit trail" />
    <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "users", label: "Users & roles" }, { value: "academy", label: "Academy rules" }, { value: "prayer", label: "Prayer sessions" }, { value: "audit", label: "Audit log" }]} /></div>
    {tab === "users" && <Users />}{tab === "academy" && <AcademySettings />}{tab === "prayer" && <PrayerSettings />}{tab === "audit" && <AuditLog />}</div>);
}
