import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Select, FormField, Input } from "@/components/ui/form";
import { Dialog } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/misc";
import ResourcePage from "@/components/ResourcePage";
import { useToast } from "@/components/ui/toast";
import { errMsg, fmtDate } from "@/lib/utils";

type Opp = { id: string; title: string; opportunity_type: string; description: string | null; eligibility: string | null; deadline: string | null; location: string | null; contact_details: string | null; status: string };
type App = { id: string; player_id: string; status: string; notes: string | null; players: { children: { full_name: string } | null } | null };
const APP_STATUS = ["linked", "applied", "shortlisted", "accepted", "rejected", "withdrawn"];

function Applications({ opp }: { opp: Opp }) {
  const { user } = useAuth(); const { toast } = useToast(); const qc = useQueryClient(); const [pid, setPid] = React.useState("");
  const { data } = useQuery({ queryKey: ["opp-apps", opp.id], queryFn: async () => (await supabase.from("opportunity_applications").select("id,player_id,status,notes,players(children(full_name))").eq("opportunity_id", opp.id)).data as unknown as App[] });
  const { data: players } = useQuery({ queryKey: ["players-opt"], staleTime: 60_000, queryFn: async () => ((await supabase.from("players").select("id,children(full_name)")).data ?? []) as unknown as { id: string; children: { full_name: string } | null }[] });
  const reload = () => qc.invalidateQueries({ queryKey: ["opp-apps", opp.id] });
  async function link() { try { const { error } = await supabase.from("opportunity_applications").insert({ opportunity_id: opp.id, player_id: pid, linked_by: user!.id }); if (error) throw error; setPid(""); reload(); } catch (e) { toast(/duplicate/i.test(errMsg(e)) ? "Player already linked" : errMsg(e), "error"); } }
  async function setStatus(id: string, status: string) { const { error } = await supabase.from("opportunity_applications").update({ status, updated_at: new Date().toISOString() }).eq("id", id); if (error) toast(errMsg(error), "error"); else reload(); }
  return (<div className="space-y-2 sm:col-span-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Linked players ({data?.length ?? 0})</p>
    <div className="flex gap-2"><Select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Select player…</option>{players?.map((p) => <option key={p.id} value={p.id}>{p.children?.full_name}</option>)}</Select><Button variant="secondary" disabled={!pid} onClick={link}><UserPlus className="h-4 w-4" />Link</Button></div>
    {data?.map((a) => <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-secondary/50 p-2.5"><span className="font-semibold">{a.players?.children?.full_name}</span><Select className="w-40" value={a.status} onChange={(e) => setStatus(a.id, e.target.value)}>{APP_STATUS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</Select></div>)}</div>);
}

export default function OpportunitiesPage() {
  void Input; void FormField; void Dialog;
  return <ResourcePage<Opp> cfg={{ title: "Opportunities", noun: "Opportunity", description: "Trials, scholarships, camps and competitions for players", table: "opportunities", orderBy: { column: "deadline", ascending: true }, createdByField: "created_by", searchText: (r) => `${r.title} ${r.opportunity_type} ${r.location}`, dialogWide: true,
    filters: [{ label: "Status", options: ["open", "closed", "archived"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })), apply: (r, v) => r.status === v }],
    columns: [{ header: "Opportunity", cell: (r) => <div><p className="font-semibold">{r.title}</p><p className="text-xs text-muted-foreground">{r.opportunity_type}{r.location ? ` · ${r.location}` : ""}</p></div> }, { header: "Deadline", cell: (r) => fmtDate(r.deadline), className: "whitespace-nowrap" }, { header: "Status", cell: (r) => <StatusBadge status={r.status} /> }],
    fields: [{ name: "title", label: "Title", required: true, full: true }, { name: "opportunity_type", label: "Type", required: true, defaultValue: "Trial", placeholder: "Trial, Scholarship, Camp…" }, { name: "deadline", label: "Deadline", type: "date" }, { name: "location", label: "Location" }, { name: "contact_details", label: "Contact details" }, { name: "eligibility", label: "Eligibility", type: "textarea", full: true }, { name: "description", label: "Description", type: "textarea", full: true }, { name: "status", label: "Status", type: "select", required: true, defaultValue: "open", options: [{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }, { value: "archived", label: "Archived" }] }],
    renderEditExtra: (r) => <Applications opp={r} /> }} />;
}
