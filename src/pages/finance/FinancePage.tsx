import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Plus, Undo2, Paperclip, ArrowDownCircle, ArrowUpCircle, Scale, HandHeart, AlertCircle, CalendarDays, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Input, Select, FormField, Textarea } from "@/components/ui/form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState, PageHeader, StatCard, StatusBadge, Tabs } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Attachments } from "@/components/Attachments";
import ResourcePage from "@/components/ResourcePage";
import { useToast } from "@/components/ui/toast";
import { uploadFile, openFile } from "@/lib/storage";
import { exportPdf, exportXlsx } from "@/lib/export";
import { errMsg, fmtDate, fmtMVR, fmtMonth, monthEnd, monthStart, monthStr, titleCase } from "@/lib/utils";

export interface Txn { id: string; txn_date: string; txn_type: "income" | "expense"; category: string; title: string; description: string | null; amount: number; payment_method: string | null; related_type: string | null; related_id: string | null; source_type: string | null; receipt_path: string | null; status: "posted" | "reversed"; reversal_reason: string | null; recorded_by: string | null; profiles?: { full_name: string } | null }
const INCOME_CATS = [["donation", "Donation"], ["event_contribution", "Event contribution"], ["sponsorship", "Sponsorship"], ["monthly_fees", "Monthly fees"], ["other", "Other income"]];
const METHODS = ["cash", "bank_transfer", "card", "mobile_payment", "cheque", "other"];

export function useTxns(from?: string, to?: string) {
  return useQuery({ queryKey: ["txns", from, to], queryFn: async () => {
    let q = supabase.from("finance_transactions").select("*").order("txn_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000); if (from) q = q.gte("txn_date", from); if (to) q = q.lte("txn_date", to);
    const { data, error } = await q; if (error) throw error; return data as unknown as Txn[];
  } });
}
const sumBy = (t: Txn[], f: (x: Txn) => boolean) => t.filter((x) => x.status === "posted" && f(x)).reduce((s, x) => s + Number(x.amount), 0);

function TxnDialog({ kind, onClose }: { kind: "income" | "expense" | null; onClose: () => void }) {
  const { user } = useAuth(); const { today } = useSettings(); const { toast } = useToast(); const qc = useQueryClient();
  const [f, setF] = React.useState({ txn_date: today(), category: "", title: "", amount: "", payment_method: "cash", description: "", related_type: "", related_id: "" }); const [file, setFile] = React.useState<File | null>(null); const [busy, setBusy] = React.useState(false);
  const { data: cats } = useQuery({ queryKey: ["expense-cats"], enabled: kind === "expense", queryFn: async () => (await supabase.from("expense_categories").select("name").eq("is_active", true).order("name")).data ?? [] });
  const { data: rel } = useQuery({ queryKey: ["related", f.related_type], enabled: !!f.related_type, queryFn: async () => {
    const m: Record<string, [string, string]> = { tournament: ["tournaments", "name"], fiesta: ["feat_fiesta_events", "name"], activity: ["activities", "title"] }; const [t, c] = m[f.related_type];
    return ((await supabase.from(t).select(`id, ${c}`).order("created_at", { ascending: false }).limit(100)).data ?? []).map((r) => ({ id: (r as unknown as Record<string, string>).id, label: (r as unknown as Record<string, string>)[c] })); } });
  React.useEffect(() => { if (kind) { setF({ txn_date: today(), category: kind === "income" ? "donation" : "", title: "", amount: "", payment_method: "cash", description: "", related_type: "", related_id: "" }); setFile(null); } }, [kind]); // eslint-disable-line
  const ok = f.title.trim() && f.category && Number(f.amount) > 0 && f.txn_date && (!f.related_type || f.related_id);
  async function submit() {
    setBusy(true);
    try {
      const receipt_path = file ? await uploadFile("finance-docs", `receipts/${kind}`, file, 15) : null;
      const { error } = await supabase.from("finance_transactions").insert({ txn_date: f.txn_date, txn_type: kind, category: f.category, title: f.title.trim(), description: f.description.trim() || null, amount: Number(f.amount), payment_method: f.payment_method, related_type: f.related_type || null, related_id: f.related_id || null, receipt_path, recorded_by: user!.id }); if (error) throw error;
      toast(`${titleCase(kind!)} recorded`); qc.invalidateQueries({ queryKey: ["txns"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); onClose();
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  return (
    <Dialog open={!!kind} onClose={onClose} title={kind === "income" ? "Record income" : "Record expense"} description="Entries can't be edited or deleted afterwards — mistakes are fixed with a reversal." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!ok} onClick={submit}>Record {kind}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={kind === "income" ? "e.g. Donation from …" : "e.g. Match balls"} /></FormField>
        <FormField label="Category" required><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Select…</option>{kind === "income" ? INCOME_CATS.filter((c) => c[0] !== "monthly_fees" && c[0] !== "sponsorship").map(([v, l]) => <option key={v} value={v}>{l}</option>) : cats?.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</Select></FormField>
        <FormField label="Amount (MVR)" required><Input type="number" inputMode="decimal" step="0.01" min="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></FormField>
        <FormField label="Date" required><Input type="date" max={today()} value={f.txn_date} onChange={(e) => setF({ ...f, txn_date: e.target.value })} /></FormField>
        <FormField label="Payment method"><Select value={f.payment_method} onChange={(e) => setF({ ...f, payment_method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</Select></FormField>
        <FormField label="Related to"><Select value={f.related_type} onChange={(e) => setF({ ...f, related_type: e.target.value, related_id: "" })}><option value="">— Nothing —</option><option value="tournament">Tournament</option><option value="fiesta">FEAT Fiesta</option><option value="activity">Activity</option></Select></FormField>
        {f.related_type && <FormField label="Which one?" required><Select value={f.related_id} onChange={(e) => setF({ ...f, related_id: e.target.value })}><option value="">Select…</option>{rel?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></FormField>}
        <FormField label="Description" className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></FormField>
        <FormField label={kind === "expense" ? "Receipt attachment" : "Supporting document"} className="sm:col-span-2"><Input type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></FormField>
      </div>
    </Dialog>
  );
}

function Ledger({ canWrite }: { canWrite: boolean }) {
  const { tz } = useSettings(); const qc = useQueryClient(); const { toast } = useToast();
  const [type, setType] = React.useState(""); const [month, setMonth] = React.useState(monthStr(tz)); const [all, setAll] = React.useState(false); const [dlg, setDlg] = React.useState<"income" | "expense" | null>(null); const [rev, setRev] = React.useState<Txn | null>(null); const [docs, setDocs] = React.useState<Txn | null>(null); const [sp] = useSearchParams();
  React.useEffect(() => { if (sp.get("new") === "1") setDlg("expense"); }, []); // eslint-disable-line
  const { data, isLoading } = useTxns(all ? undefined : monthStart(month), all ? undefined : monthEnd(month));
  const rows = (data ?? []).filter((t) => !type || t.txn_type === type);
  const inc = sumBy(data ?? [], (t) => t.txn_type === "income"), exp = sumBy(data ?? [], (t) => t.txn_type === "expense");
  const exportRows = () => rows.map((t) => ({ Date: fmtDate(t.txn_date), Type: titleCase(t.txn_type), Category: titleCase(t.category), Title: t.title, Method: titleCase(t.payment_method ?? ""), Amount: Number(t.amount), Status: titleCase(t.status) }));
  return (<div className="space-y-4">
    <div className="grid grid-cols-3 gap-3"><StatCard label="Income" value={fmtMVR(inc)} icon={ArrowDownCircle} tone="green" /><StatCard label="Expenses" value={fmtMVR(exp)} icon={ArrowUpCircle} tone="red" /><StatCard label="Net" value={fmtMVR(inc - exp)} icon={Scale} /></div>
    <Card className="flex flex-wrap items-end gap-3 p-3"><FormField label="Month"><Input type="month" disabled={all} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" /></FormField>
      <label className="flex h-10 items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4" checked={all} onChange={(e) => setAll(e.target.checked)} />All time</label>
      <FormField label="Type"><Select value={type} onChange={(e) => setType(e.target.value)} className="w-36"><option value="">All</option><option value="income">Income</option><option value="expense">Expenses</option></Select></FormField>
      <div className="ml-auto flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportXlsx(`ledger-${all ? "all" : month}`, exportRows())}><Download className="h-4 w-4" />Excel</Button><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportPdf(`ledger-${all ? "all" : month}`, "Financial Transactions", exportRows(), all ? "All time" : fmtMonth(month))}><Download className="h-4 w-4" />PDF</Button>
        {canWrite && <><Button variant="success" size="sm" onClick={() => setDlg("income")}><Plus className="h-4 w-4" />Income</Button><Button size="sm" onClick={() => setDlg("expense")}><Plus className="h-4 w-4" />Expense</Button></>}</div></Card>
    <Card><DataTable loading={isLoading} rows={rows} rowKey={(r) => r.id} empty={<EmptyState title="No transactions" />} columns={[
      { header: "Date", cell: (r) => fmtDate(r.txn_date), className: "whitespace-nowrap" }, { header: "Details", cell: (r) => <div className={r.status === "reversed" ? "opacity-50" : ""}><p className="font-medium">{r.title}</p><p className="text-xs text-muted-foreground">{titleCase(r.category)}{r.payment_method ? ` · ${titleCase(r.payment_method)}` : ""}{r.status === "reversed" && r.reversal_reason ? ` · reversed: ${r.reversal_reason}` : ""}</p></div> },
      { header: "Amount", cell: (r) => <span className={`font-semibold ${r.status === "reversed" ? "line-through opacity-50" : r.txn_type === "income" ? "text-success" : "text-destructive"}`}>{r.txn_type === "income" ? "+" : "−"}{fmtMVR(r.amount)}</span>, align: "right" },
      { header: "Status", cell: (r) => <StatusBadge status={r.status} />, hideBelow: "md" },
      { header: "", cell: (r) => <div className="flex justify-end gap-1">{r.receipt_path && <Button size="sm" variant="ghost" aria-label="Receipt" onClick={() => openFile("finance-docs", r.receipt_path!)}><Paperclip className="h-4 w-4" /></Button>}<Button size="sm" variant="ghost" onClick={() => setDocs(r)} aria-label="Documents">Docs</Button>{canWrite && r.status === "posted" && r.source_type !== "fee_payment" && r.source_type !== "reversal" && <Button size="sm" variant="ghost" aria-label="Reverse" onClick={() => setRev(r)}><Undo2 className="h-4 w-4" /></Button>}</div> }]} /></Card>
    <TxnDialog kind={dlg} onClose={() => setDlg(null)} />
    <Dialog open={!!docs} onClose={() => setDocs(null)} title={docs?.title ?? ""}>{docs && <Attachments scope="finance" entityType="finance_transaction" entityId={docs.id} canUpload={canWrite} />}</Dialog>
    <ConfirmDialog open={!!rev} onClose={() => setRev(null)} title="Reverse this transaction?" message={rev ? `${rev.title} · ${fmtMVR(rev.amount)}. It will remain in the ledger marked as reversed and be excluded from totals. To correct it, record a new entry afterwards.` : ""} destructive askReason confirmLabel="Reverse"
      onConfirm={async (reason) => { try { const { error } = await supabase.rpc("reverse_finance_transaction", { p_txn: rev!.id, p_reason: reason }); if (error) throw error; toast("Transaction reversed"); qc.invalidateQueries({ queryKey: ["txns"] }); qc.invalidateQueries({ queryKey: ["sponsorships"] }); qc.invalidateQueries({ queryKey: ["event_financial_support"] }); } catch (e) { toast(errMsg(e), "error"); throw e; } }} />
  </div>);
}

function FinDashboard() {
  const { data: t } = useTxns(); const { data: stats } = useQuery({ queryKey: ["dashboard", "stats"], queryFn: async () => (await supabase.rpc("get_dashboard_stats")).data as Record<string, number> });
  const { tz } = useSettings(); const m = monthStr(tz); const all = t ?? [];
  const chart = React.useMemo(() => Array.from({ length: 6 }, (_, i) => { const d = new Date(`${m}-01T00:00:00`); d.setMonth(d.getMonth() - (5 - i)); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; return { label: fmtDate(`${k}-01`, "MMM"), Income: sumBy(all, (x) => x.txn_type === "income" && x.txn_date.startsWith(k)), Expenses: sumBy(all, (x) => x.txn_type === "expense" && x.txn_date.startsWith(k)) }; }), [all, m]);
  const inc = sumBy(all, (x) => x.txn_type === "income"), exp = sumBy(all, (x) => x.txn_type === "expense");
  return (<div className="space-y-4"><div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
    <StatCard label="Total income" value={fmtMVR(inc)} icon={ArrowDownCircle} tone="green" /><StatCard label="Total expenses" value={fmtMVR(exp)} icon={ArrowUpCircle} tone="red" /><StatCard label="Current balance" value={fmtMVR(inc - exp)} icon={Scale} /><StatCard label="Outstanding fees" value={fmtMVR(stats?.fees_outstanding)} icon={AlertCircle} tone="amber" />
    <StatCard label="Income this month" value={fmtMVR(sumBy(all, (x) => x.txn_type === "income" && x.txn_date.startsWith(m)))} icon={CalendarDays} tone="green" /><StatCard label="Expenses this month" value={fmtMVR(sumBy(all, (x) => x.txn_type === "expense" && x.txn_date.startsWith(m)))} icon={CalendarDays} tone="red" />
    <StatCard label="Sponsor contributions" value={fmtMVR(sumBy(all, (x) => x.category === "sponsorship"))} icon={HandHeart} tone="blue" /><StatCard label="Event financial support" value={fmtMVR(sumBy(all, (x) => x.category === "event_contribution"))} icon={HandHeart} tone="blue" /></div>
    <Card><CardHeader><CardTitle>Income vs expenses — last 6 months</CardTitle></CardHeader><CardContent className="h-72 pt-2"><ResponsiveContainer><BarChart data={chart} margin={{ left: -8 }}><CartesianGrid vertical={false} stroke="#e5eaf1" /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} /><YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} /><Tooltip formatter={(v: number) => fmtMVR(v)} cursor={{ fill: "#0B25450a" }} contentStyle={{ borderRadius: 10, border: "none", boxShadow: "0 8px 24px #0b254526" }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="Income" fill="#1f8a5b" radius={[4, 4, 0, 0]} /><Bar dataKey="Expenses" fill="#d64545" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></CardContent></Card></div>);
}

type Spons = { id: string; sponsor_id: string; sponsorship_type: string; amount: number; sponsored_on: string; purpose: string | null; status: string; sponsors: { name: string; organization: string | null } };
function DocsButton({ type, id, title, canWrite }: { type: string; id: string; title: string; canWrite: boolean }) {
  const [o, setO] = React.useState(false);
  return <><Button size="sm" variant="ghost" onClick={() => setO(true)}><Paperclip className="h-3.5 w-3.5" />Docs</Button><Dialog open={o} onClose={() => setO(false)} title={title} description="Agreements and supporting documents"><Attachments scope="finance" entityType={type} entityId={id} canUpload={canWrite} /></Dialog></>;
}

export default function FinancePage() {
  const { roles } = useAuth(); const canWrite = roles.some((r) => ["super_admin", "finance_officer"].includes(r)); const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") ?? "dashboard"; const setTab = (t: string) => setSp({ tab: t });
  return (<div><PageHeader title="Finance" description="Income, expenses, sponsors and event support — MVR" />
    <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "dashboard", label: "Dashboard" }, { value: "transactions", label: "Transactions" }, { value: "sponsors", label: "Sponsors" }, { value: "sponsorships", label: "Contributions" }, { value: "support", label: "Event support" }, { value: "reports", label: "Reports" }, { value: "categories", label: "Expense categories" }]} /></div>
    {tab === "dashboard" && <FinDashboard />}{tab === "transactions" && <Ledger canWrite={canWrite} />}
    {tab === "sponsors" && <ResourcePage<{ id: string; name: string; organization: string | null; contact_person: string | null; phone: string | null; email: string | null }> cfg={{ embedded: true, title: "Sponsors", noun: "Sponsor", table: "sponsors", orderBy: { column: "name" }, canCreate: canWrite, canEdit: canWrite, createdByField: "created_by", searchText: (r) => `${r.name} ${r.organization} ${r.contact_person}`,
      columns: [{ header: "Sponsor", cell: (r) => <div><p className="font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">{r.organization}</p></div> }, { header: "Contact", cell: (r) => <div><p>{r.contact_person ?? "—"}</p><p className="text-xs text-muted-foreground">{r.phone}</p></div>, hideBelow: "sm" }, { header: "E-mail", cell: (r) => r.email ?? "—", hideBelow: "md" }],
      fields: [{ name: "name", label: "Sponsor name", required: true }, { name: "organization", label: "Organization" }, { name: "contact_person", label: "Contact person" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "E-mail", type: "email" }, { name: "notes", label: "Notes", type: "textarea" }],
      renderEditExtra: (r) => <Attachments scope="finance" entityType="sponsor" entityId={r.id} canUpload={canWrite} title="Sponsor documents" />, exportName: "sponsors", exportRow: (r) => ({ Sponsor: r.name, Organization: r.organization ?? "", Contact: r.contact_person ?? "", Phone: r.phone ?? "", Email: r.email ?? "" }) }} />}
    {tab === "sponsorships" && <ResourcePage<Spons> cfg={{ embedded: true, title: "Sponsorship contributions", noun: "Contribution", table: "sponsorships", select: "*, sponsors(name, organization)", orderBy: { column: "sponsored_on", ascending: false }, canCreate: canWrite, canEdit: false, createdByField: "recorded_by", queryKeyExtra: ["list"],
      columns: [{ header: "Sponsor", cell: (r) => <div><p className="font-semibold">{r.sponsors?.name}</p><p className="text-xs text-muted-foreground">{r.sponsorship_type}{r.purpose ? ` · ${r.purpose}` : ""}</p></div> }, { header: "Date", cell: (r) => fmtDate(r.sponsored_on), hideBelow: "sm" }, { header: "Amount", cell: (r) => fmtMVR(r.amount), align: "right" }, { header: "Status", cell: (r) => <StatusBadge status={r.status === "active" ? "posted" : r.status} /> }],
      rowActions: (r) => <DocsButton type="sponsorship" id={r.id} title={`${r.sponsors?.name} — agreement`} canWrite={canWrite} />,
      fields: [{ name: "sponsor_id", label: "Sponsor", type: "select", required: true, optionsQuery: { table: "sponsors", label: "name" } }, { name: "sponsorship_type", label: "Type", required: true, defaultValue: "Cash", placeholder: "Cash, equipment, kit, venue…" }, { name: "amount", label: "Contribution amount (MVR)", type: "number", required: true, min: 0.01 }, { name: "sponsored_on", label: "Sponsorship date", type: "date", required: true }, { name: "purpose", label: "Purpose", full: true }, { name: "agreement_notes", label: "Agreement notes", type: "textarea" }],
      emptyHint: "Each contribution automatically posts an income entry. Add the sponsor first under Sponsors. Upload the agreement with the Docs button." }} />}
    {tab === "support" && <ResourcePage<{ id: string; event_name: string; supporter: string; amount: number; received_on: string; purpose: string | null; status: string }> cfg={{ embedded: true, title: "Event financial support", noun: "Support", table: "event_financial_support", orderBy: { column: "received_on", ascending: false }, canCreate: canWrite, canEdit: false, createdByField: "recorded_by",
      columns: [{ header: "Event", cell: (r) => <div><p className="font-semibold">{r.event_name}</p><p className="text-xs text-muted-foreground">{r.supporter}</p></div> }, { header: "Received", cell: (r) => fmtDate(r.received_on), hideBelow: "sm" }, { header: "Purpose", cell: (r) => r.purpose ?? "—", hideBelow: "md" }, { header: "Amount", cell: (r) => fmtMVR(r.amount), align: "right" }, { header: "Status", cell: (r) => <StatusBadge status={r.status === "active" ? "posted" : r.status} /> }],
      rowActions: (r) => <DocsButton type="event_support" id={r.id} title={r.event_name} canWrite={canWrite} />,
      fields: [{ name: "event_name", label: "Event name", required: true }, { name: "supporter", label: "Supporting organization / person", required: true }, { name: "amount", label: "Support amount (MVR)", type: "number", required: true, min: 0.01 }, { name: "received_on", label: "Date received", type: "date", required: true }, { name: "purpose", label: "Purpose", type: "textarea" }] }} />}
    {tab === "reports" && <FinanceReports />}
    {tab === "categories" && <ResourcePage<{ id: string; name: string; is_active: boolean }> cfg={{ embedded: true, title: "Expense categories", noun: "Category", table: "expense_categories", orderBy: { column: "name" }, canCreate: canWrite, canEdit: canWrite, columns: [{ header: "Category", cell: (r) => <b>{r.name}</b> }, { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} /> }], fields: [{ name: "name", label: "Category name", required: true }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true }] }} />}
  </div>);
}

export function FinanceReports() {
  const { tz, today } = useSettings(); const [kind, setKind] = React.useState("monthly"); const [day, setDay] = React.useState(today()); const [month, setMonth] = React.useState(monthStr(tz)); const [year, setYear] = React.useState(today().slice(0, 4));
  const [from, to, label] = kind === "daily" ? [day, day, fmtDate(day)] : kind === "annual" ? [`${year}-01-01`, `${year}-12-31`, year] : [monthStart(month), monthEnd(month), fmtMonth(month)];
  const { data } = useTxns(from, to); const t = (data ?? []).filter((x) => x.status === "posted");
  const grp = (f: (x: Txn) => boolean, key: (x: Txn) => string) => { const m: Record<string, number> = {}; t.filter(f).forEach((x) => { m[key(x)] = (m[key(x)] ?? 0) + Number(x.amount); }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const income = grp((x) => x.txn_type === "income", (x) => titleCase(x.category)), expense = grp((x) => x.txn_type === "expense", (x) => x.category);
  const sponsors = t.filter((x) => x.category === "sponsorship"), events = t.filter((x) => x.related_type || x.category === "event_contribution");
  const inc = income.reduce((s, [, v]) => s + v, 0), exp = expense.reduce((s, [, v]) => s + v, 0);
  const rows = () => [...income.map(([c, v]) => ({ Section: "Income", Category: c, Amount: v })), { Section: "Income", Category: "TOTAL INCOME", Amount: inc }, ...expense.map(([c, v]) => ({ Section: "Expense", Category: c, Amount: v })), { Section: "Expense", Category: "TOTAL EXPENSES", Amount: exp }, { Section: "Net", Category: "Net surplus / (deficit)", Amount: inc - exp }];
  const detail = () => t.map((x) => ({ Date: fmtDate(x.txn_date), Type: titleCase(x.txn_type), Category: titleCase(x.category), Title: x.title, Amount: Number(x.amount) }));
  return (<div className="space-y-4"><Card className="flex flex-wrap items-end gap-3 p-3"><FormField label="Report"><Select value={kind} onChange={(e) => setKind(e.target.value)} className="w-40"><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="annual">Annual</option></Select></FormField>
    {kind === "daily" && <FormField label="Date"><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></FormField>}{kind === "monthly" && <FormField label="Month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></FormField>}{kind === "annual" && <FormField label="Year"><Input type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} className="w-28" /></FormField>}
    <div className="ml-auto flex gap-2"><Button variant="outline" size="sm" onClick={() => exportXlsx(`finance-${kind}-${label}`, rows())}><Download className="h-4 w-4" />Summary Excel</Button><Button variant="outline" size="sm" onClick={() => exportXlsx(`finance-detail-${kind}-${label}`, detail())}><Download className="h-4 w-4" />Detail Excel</Button><Button variant="outline" size="sm" onClick={() => exportPdf(`finance-${kind}-${label}`, `${titleCase(kind)} Financial Report`, rows(), label)}><Download className="h-4 w-4" />PDF</Button></div></Card>
    <div className="grid grid-cols-3 gap-3"><StatCard label="Income" value={fmtMVR(inc)} icon={ArrowDownCircle} tone="green" /><StatCard label="Expenses" value={fmtMVR(exp)} icon={ArrowUpCircle} tone="red" /><StatCard label="Net" value={fmtMVR(inc - exp)} icon={Scale} /></div>
    <div className="grid gap-4 md:grid-cols-2">{[["Income report", income], ["Expense report", expense]].map(([title, list]) => (<Card key={title as string}><CardHeader><CardTitle>{title as string}</CardTitle></CardHeader><CardContent className="pt-3">{(list as [string, number][]).length ? <ul className="divide-y">{(list as [string, number][]).map(([c, v]) => <li key={c} className="flex justify-between py-2 text-sm"><span>{c}</span><b className="tnum">{fmtMVR(v)}</b></li>)}</ul> : <p className="py-3 text-sm text-muted-foreground">No entries.</p>}</CardContent></Card>))}</div>
    <div className="grid gap-4 md:grid-cols-2"><Card><CardHeader><CardTitle>Sponsor contributions</CardTitle></CardHeader><CardContent className="pt-3">{sponsors.length ? <ul className="divide-y">{sponsors.map((s) => <li key={s.id} className="flex justify-between gap-3 py-2 text-sm"><span className="truncate">{s.title.replace("Sponsorship — ", "")} <span className="text-xs text-muted-foreground">{fmtDate(s.txn_date, "dd MMM")}</span></span><b className="tnum">{fmtMVR(s.amount)}</b></li>)}</ul> : <p className="py-3 text-sm text-muted-foreground">None in this period.</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>Event finance</CardTitle></CardHeader><CardContent className="pt-3">{events.length ? <ul className="divide-y">{events.map((s) => <li key={s.id} className="flex justify-between gap-3 py-2 text-sm"><span className="flex items-center gap-2 truncate"><Badge tone={s.txn_type === "income" ? "green" : "red"}>{s.txn_type}</Badge>{s.title}</span><b className="tnum">{fmtMVR(s.amount)}</b></li>)}</ul> : <p className="py-3 text-sm text-muted-foreground">None in this period.</p>}</CardContent></Card></div></div>);
}
