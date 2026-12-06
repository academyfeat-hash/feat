import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea, FormField } from "@/components/ui/form";
import { Badge, EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { errMsg, titleCase } from "@/lib/utils";

type A = { id: string; title: string; body: string; category: string; audience: string; created_at: string; profiles?: { full_name: string } | null };
const AUD = [["everyone", "Everyone"], ["all_parents", "All parents"], ["groups", "Parents & coaches of selected groups"], ["coaches", "All coaches"], ["exco", "EXCO members"], ["children", "Parents of selected children"]];
const CATS = ["announcement", "schedule_change", "tournament", "activity", "fee_reminder", "notice"];

export default function AnnouncementsPage() {
  const { hasRole } = useAuth(); const { toast } = useToast(); const qc = useQueryClient(); const canPost = hasRole("academy_admin", "coach", "exco_member", "finance_officer");
  const [open, setOpen] = React.useState(false); const [busy, setBusy] = React.useState(false); const [f, setF] = React.useState({ title: "", body: "", category: "announcement", audience: "all_parents" }); const [targets, setTargets] = React.useState<string[]>([]);
  const { data, isLoading } = useQuery({ queryKey: ["announcements"], queryFn: async () => (await supabase.from("announcements").select("*, profiles:created_by(full_name)").order("created_at", { ascending: false }).limit(100)).data as unknown as A[] });
  const { data: groups } = useQuery({ queryKey: ["grp-opt"], enabled: open && f.audience === "groups", queryFn: async () => (await supabase.from("training_groups").select("id,name").order("name")).data ?? [] });
  const { data: kids } = useQuery({ queryKey: ["kids-opt"], enabled: open && f.audience === "children", queryFn: async () => (await supabase.from("children").select("id,full_name").eq("status", "active").order("full_name")).data ?? [] });
  const list = f.audience === "groups" ? (groups ?? []).map((g) => ({ id: g.id, label: g.name })) : f.audience === "children" ? (kids ?? []).map((k) => ({ id: k.id, label: k.full_name })) : [];
  const needsTargets = f.audience === "groups" || f.audience === "children";
  const audOpts = AUD.filter(([v]) => hasRole("academy_admin") || v === "groups" || v === "children" || (v === "all_parents" && hasRole("exco_member")));
  async function send() {
    setBusy(true);
    try { const { error } = await supabase.rpc("create_announcement", { p_title: f.title.trim(), p_body: f.body.trim(), p_category: f.category, p_audience: f.audience, p_targets: needsTargets ? targets : [] }); if (error) throw error; toast("Announcement sent"); qc.invalidateQueries({ queryKey: ["announcements"] }); qc.invalidateQueries({ queryKey: ["notifications"] }); setOpen(false); setF({ title: "", body: "", category: "announcement", audience: "all_parents" }); setTargets([]); }
    catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  return (<div><PageHeader title="Announcements" description="Messages and notices from the academy" actions={canPost && <Button onClick={() => setOpen(true)}><Send className="h-4 w-4" />New announcement</Button>} />
    {isLoading ? <Skeleton className="h-32" /> : !data?.length ? <Card><EmptyState icon={Megaphone} title="No announcements yet" /></Card> : <div className="stagger space-y-3">{data.map((a) => <Card key={a.id} className="p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-display text-lg font-bold">{a.title}</h3><Badge tone="navy">{titleCase(a.category)}</Badge></div><p className="mt-1 whitespace-pre-wrap text-sm">{a.body}</p><p className="mt-2 text-xs text-muted-foreground">{a.profiles?.full_name ?? "Academy"} · {new Date(a.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Indian/Maldives" })} · To: {titleCase(a.audience)}</p></Card>)}</div>}
    <Dialog open={open} onClose={() => setOpen(false)} title="New announcement" className="sm:max-w-xl" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} disabled={!f.title.trim() || !f.body.trim() || (needsTargets && !targets.length)} onClick={send}>Send</Button></>}>
      <div className="space-y-4"><FormField label="Title" required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></FormField><FormField label="Message" required><Textarea className="min-h-28" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></FormField>
        <div className="grid gap-4 sm:grid-cols-2"><FormField label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select></FormField><FormField label="Audience"><Select value={f.audience} onChange={(e) => { setF({ ...f, audience: e.target.value }); setTargets([]); }}>{audOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FormField></div>
        {needsTargets && <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">{list.map((x) => <label key={x.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-secondary"><input type="checkbox" checked={targets.includes(x.id)} onChange={(e) => setTargets(e.target.checked ? [...targets, x.id] : targets.filter((t) => t !== x.id))} />{x.label}</label>)}{!list.length && <p className="p-2 text-sm text-muted-foreground">Nothing available to select.</p>}</div>}
        <p className="text-xs text-muted-foreground">Recipients are resolved on the server; you can only target groups or children you are allowed to manage.</p></div></Dialog></div>);
}
