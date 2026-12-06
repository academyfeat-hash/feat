import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Printer, Wand2, Banknote, Undo2, Ban } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Input, Select, FormField, Textarea } from "@/components/ui/form";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, PageHeader, StatCard, StatusBadge, Tabs } from "@/components/ui/misc";
import { DataTable } from "@/components/DataTable";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import ResourcePage from "@/components/ResourcePage";
import { useToast } from "@/components/ui/toast";
import { printReceipt, type ReceiptData } from "@/lib/receipt";
import { exportPdf, exportXlsx } from "@/lib/export";
import { errMsg, fmtDate, fmtMVR, fmtMonth, monthStr, titleCase } from "@/lib/utils";
import { Wallet, AlertCircle, CheckCircle2, Users } from "lucide-react";
import type { MonthlyFee, FeePayment } from "@/types";

const METHODS = ["cash", "bank_transfer", "card", "mobile_payment", "cheque", "other"];
type PayRow = FeePayment & { profiles?: { full_name: string } | null; monthly_fees: { fee_month: string; amount_due: number; amount_paid: number; children: { full_name: string; reg_no: string | null } } };

const toReceipt = (p: PayRow): ReceiptData => ({ receipt_no: p.receipt_no, amount: Number(p.amount), paid_on: p.paid_on, payment_method: p.payment_method, reference: p.reference, child_name: p.monthly_fees.children.full_name, reg_no: p.monthly_fees.children.reg_no, fee_month: p.monthly_fees.fee_month, amount_due: Number(p.monthly_fees.amount_due), amount_paid_total: Number(p.monthly_fees.amount_paid), balance: Number(p.monthly_fees.amount_due) - Number(p.monthly_fees.amount_paid), received_by: p.profiles?.full_name, status: p.status });

function PayDialog({ fee, onClose }: { fee: MonthlyFee | null; onClose: () => void }) {
  const { today } = useSettings(); const qc = useQueryClient(); const { toast } = useToast();
  const [amount, setAmount] = React.useState(""); const [method, setMethod] = React.useState("cash"); const [date, setDate] = React.useState(today()); const [ref, setRef] = React.useState(""); const [note, setNote] = React.useState(""); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (fee) { setAmount(String(fee.balance)); setMethod("cash"); setDate(today()); setRef(""); setNote(""); } }, [fee]); // eslint-disable-line
  async function submit() {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("record_fee_payment", { p_fee: fee!.id, p_amount: Number(amount), p_method: method, p_paid_on: date, p_reference: ref || null, p_note: note || null }); if (error) throw error;
      toast(`Payment recorded — receipt ${(data as FeePayment).receipt_no}`); qc.invalidateQueries({ queryKey: ["fees"] }); qc.invalidateQueries({ queryKey: ["payments"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["child-fees"] }); qc.invalidateQueries({ queryKey: ["txns"] });
      const { data: full } = await supabase.from("fee_payments").select("*, monthly_fees(fee_month, amount_due, amount_paid, children(full_name, reg_no))").eq("id", (data as FeePayment).id).single();
      onClose(); if (full && confirm("Print receipt now?")) printReceipt(toReceipt(full as unknown as PayRow));
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(false); }
  }
  return (
    <Dialog open={!!fee} onClose={onClose} title="Record payment" description={fee ? `${fee.child_name} · ${fmtMonth(fee.fee_month.slice(0, 7))} · balance ${fmtMVR(fee.balance)}` : ""} className="sm:max-w-md"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!(Number(amount) > 0) || Number(amount) > Number(fee?.balance ?? 0)} onClick={submit}><Banknote className="h-4 w-4" />Record payment</Button></>}>
      <div className="space-y-4">
        <FormField label="Amount (MVR)" required hint="Enter less than the balance for a partial payment" error={Number(amount) > Number(fee?.balance ?? 0) ? "Exceeds the outstanding balance" : undefined}><Input type="number" inputMode="decimal" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>
        <div className="grid grid-cols-2 gap-3"><FormField label="Method"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</Select></FormField><FormField label="Payment date"><Input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></FormField></div>
        <FormField label="Reference / transfer no."><Input value={ref} onChange={(e) => setRef(e.target.value)} /></FormField><FormField label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
      </div>
    </Dialog>
  );
}

function PaymentsList({ childId, canReverse }: { childId?: string; canReverse: boolean }) {
  const qc = useQueryClient(); const { toast } = useToast(); const [rev, setRev] = React.useState<PayRow | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["payments", childId], queryFn: async () => {
    let q = supabase.from("fee_payments").select("*, monthly_fees!inner(fee_month, amount_due, amount_paid, child_id, children(full_name, reg_no))").order("created_at", { ascending: false }).limit(300); if (childId) q = q.eq("monthly_fees.child_id", childId);
    const { data, error } = await q; if (error) throw error;
    const ids = Array.from(new Set((data ?? []).map((p) => p.received_by).filter(Boolean))); const { data: pr } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids as string[]) : { data: [] };
    const names = Object.fromEntries((pr ?? []).map((x) => [x.id, x.full_name])); return (data ?? []).map((p) => ({ ...p, profiles: p.received_by && names[p.received_by] ? { full_name: names[p.received_by] } : null })) as unknown as PayRow[];
  } });
  return (<>
    <Card><DataTable loading={isLoading} rows={data} rowKey={(r) => r.id} empty={<EmptyState title="No payments yet" />} columns={[
      { header: "Receipt", cell: (r) => <span className="font-mono text-xs font-semibold">{r.receipt_no}</span> }, { header: "Date", cell: (r) => fmtDate(r.paid_on), hideBelow: "sm" },
      { header: "Child", cell: (r) => <div><p className="font-medium">{r.monthly_fees.children.full_name}</p><p className="text-xs text-muted-foreground">{fmtMonth(r.monthly_fees.fee_month.slice(0, 7))}</p></div> },
      { header: "Method", cell: (r) => titleCase(r.payment_method), hideBelow: "md" }, { header: "Amount", cell: (r) => <span className={r.status === "reversed" ? "line-through opacity-60" : ""}>{fmtMVR(r.amount)}</span>, align: "right" }, { header: "Status", cell: (r) => <StatusBadge status={r.status} />, hideBelow: "sm" },
      { header: "", cell: (r) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" aria-label="Print receipt" onClick={() => printReceipt(toReceipt(r))}><Printer className="h-4 w-4" /></Button>{canReverse && r.status === "valid" && <Button size="sm" variant="ghost" aria-label="Reverse" onClick={() => setRev(r)}><Undo2 className="h-4 w-4" /></Button>}</div> }]} /></Card>
    <ConfirmDialog open={!!rev} onClose={() => setRev(null)} title="Reverse this payment?" message={rev ? `${rev.receipt_no} · ${fmtMVR(rev.amount)}. The payment stays in the records marked as reversed and the fee balance is restored.` : ""} destructive askReason confirmLabel="Reverse payment"
      onConfirm={async (reason) => { try { const { error } = await supabase.rpc("reverse_fee_payment", { p_payment: rev!.id, p_reason: reason }); if (error) throw error; toast("Payment reversed"); qc.invalidateQueries({ queryKey: ["payments"] }); qc.invalidateQueries({ queryKey: ["fees"] }); qc.invalidateQueries({ queryKey: ["txns"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); } catch (e) { toast(errMsg(e), "error"); throw e; } }} />
  </>);
}

function ParentFees() {
  const [sp, setSp] = useSearchParams(); const { data: kids } = useQuery({ queryKey: ["my-kids"], queryFn: async () => (await supabase.from("children").select("id,full_name").order("full_name")).data ?? [] });
  const child = sp.get("child") ?? kids?.[0]?.id ?? "";
  const { data: fees, isLoading } = useQuery({ queryKey: ["fees", "parent", child], enabled: !!child, queryFn: async () => (await supabase.from("v_monthly_fees").select("*").eq("child_id", child).order("fee_month", { ascending: false })).data as unknown as MonthlyFee[] });
  const owed = (fees ?? []).filter((f) => ["pending", "partially_paid", "overdue"].includes(f.effective_status)).reduce((s, f) => s + Number(f.balance), 0); const paid = (fees ?? []).reduce((s, f) => s + Number(f.amount_paid), 0);
  return (<div className="space-y-4"><PageHeader title="Monthly Fees" description="Fee records, payments and receipts" />
    {(kids?.length ?? 0) > 1 && <Select className="max-w-xs" value={child} onChange={(e) => setSp({ child: e.target.value })}>{kids?.map((k) => <option key={k.id} value={k.id}>{k.full_name}</option>)}</Select>}
    <div className="grid grid-cols-2 gap-3"><StatCard label="Total paid" value={fmtMVR(paid)} icon={CheckCircle2} tone="green" /><StatCard label="Pending / overdue" value={fmtMVR(owed)} icon={AlertCircle} tone={owed ? "red" : "green"} /></div>
    <Card><DataTable loading={isLoading} rows={fees} rowKey={(r) => r.id} empty={<EmptyState title="No fee records yet" />} columns={[{ header: "Month", cell: (r) => fmtMonth(r.fee_month.slice(0, 7)) }, { header: "Fee", cell: (r) => fmtMVR(r.amount_due), align: "right" }, { header: "Paid", cell: (r) => fmtMVR(r.amount_paid), align: "right" }, { header: "Pending", cell: (r) => fmtMVR(r.balance), align: "right" }, { header: "Due", cell: (r) => fmtDate(r.due_date), hideBelow: "sm" }, { header: "Status", cell: (r) => <StatusBadge status={r.effective_status} /> }]} /></Card>
    <h2 className="pt-2 font-semibold">Payment history & receipts</h2><PaymentsList childId={child || undefined} canReverse={false} /></div>);
}

function StaffFees() {
  const { roles } = useAuth(); const { tz } = useSettings(); const qc = useQueryClient(); const { toast } = useToast(); const [sp] = useSearchParams();
  const canFees = roles.some((r) => ["super_admin", "academy_admin", "finance_officer"].includes(r)); const canPlans = roles.some((r) => ["super_admin", "finance_officer"].includes(r));
  const [tab, setTab] = React.useState("fees"); const [month, setMonth] = React.useState(monthStr(tz)); const [status, setStatus] = React.useState(""); const [q, setQ] = React.useState(""); const [pay, setPay] = React.useState<MonthlyFee | null>(null); const [waive, setWaive] = React.useState<MonthlyFee | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["fees", month], queryFn: async () => { const { data, error } = await supabase.from("v_monthly_fees").select("*").eq("fee_month", `${month}-01`).order("child_name"); if (error) throw error; return data as unknown as MonthlyFee[]; } });
  const gen = useMutation({ mutationFn: async () => { const { data, error } = await supabase.rpc("generate_monthly_fees", { p_month: `${month}-01` }); if (error) throw error; return data as { created: number; skipped_no_fee: number }; },
    onSuccess: (r) => { toast(`${r.created} fee record(s) created${r.skipped_no_fee ? ` · ${r.skipped_no_fee} skipped (no fee set)` : ""}`, r.created || !r.skipped_no_fee ? "success" : "info"); qc.invalidateQueries({ queryKey: ["fees"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); }, onError: (e) => toast(errMsg(e), "error") });
  const rows = (data ?? []).filter((f) => (!status || f.effective_status === status) && (!q || `${f.child_name} ${f.reg_no}`.toLowerCase().includes(q.toLowerCase()) ));
  const sum = (data ?? []).reduce((a, f) => ({ due: a.due + (f.status === "waived" ? 0 : Number(f.amount_due)), paid: a.paid + Number(f.amount_paid) }), { due: 0, paid: 0 });
  const exportRows = () => rows.map((f) => ({ Child: f.child_name, "Reg no": f.reg_no ?? "", Month: fmtMonth(month), Due: Number(f.amount_due), Paid: Number(f.amount_paid), Balance: Number(f.balance), "Due date": fmtDate(f.due_date), Status: titleCase(f.effective_status) }));
  void sp;
  return (<div><PageHeader title="Monthly Fees" description="Generate fees, record payments and issue receipts" />
    <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "fees", label: "Monthly fees" }, { value: "payments", label: "Payments & receipts" }, ...(canFees ? [{ value: "plans", label: "Fee plans" }] : [])]} /></div>
    {tab === "fees" && <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Billed" value={fmtMVR(sum.due)} icon={Wallet} /><StatCard label="Collected" value={fmtMVR(sum.paid)} icon={CheckCircle2} tone="green" /><StatCard label="Outstanding" value={fmtMVR(sum.due - sum.paid)} icon={AlertCircle} tone="red" /><StatCard label="Children billed" value={data?.length ?? 0} icon={Users} tone="blue" /></div>
      <Card className="flex flex-wrap items-end gap-3 p-3"><FormField label="Month"><Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" /></FormField>
        <FormField label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44"><option value="">All</option><option value="pending">Pending</option><option value="partially_paid">Partially paid</option><option value="paid">Paid</option><option value="overdue">Overdue</option><option value="waived">Waived</option></Select></FormField>
        <FormField label="Search" className="min-w-40 flex-1"><Input placeholder="Child name or reg. no." value={q} onChange={(e) => setQ(e.target.value)} /></FormField>
        <div className="flex gap-2"><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportXlsx(`fees-${month}`, exportRows())}><Download className="h-4 w-4" />Excel</Button><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportPdf(`fees-${month}`, "Monthly Fee Collection", exportRows(), fmtMonth(month))}><Download className="h-4 w-4" />PDF</Button>
          {canFees && <Button loading={gen.isPending} onClick={() => confirm(`Generate fee records for ${fmtMonth(month)} for all active children? Existing records are never duplicated.`) && gen.mutate()}><Wand2 className="h-4 w-4" />Generate {fmtMonth(month)}</Button>}</div></Card>
      <Card><DataTable loading={isLoading} rows={rows} rowKey={(r) => r.id} empty={<EmptyState title="No fee records for this month" hint={canFees ? "Use “Generate” to create this month's fees for all active children." : undefined} />} columns={[
        { header: "Child", cell: (r) => <div><p className="font-semibold">{r.child_name}</p><p className="text-xs text-muted-foreground">{r.reg_no}</p></div> }, { header: "Due", cell: (r) => fmtMVR(r.amount_due), align: "right", hideBelow: "sm" }, { header: "Paid", cell: (r) => fmtMVR(r.amount_paid), align: "right", hideBelow: "sm" }, { header: "Balance", cell: (r) => <b>{fmtMVR(r.balance)}</b>, align: "right" }, { header: "Due date", cell: (r) => fmtDate(r.due_date), hideBelow: "md" }, { header: "Status", cell: (r) => <StatusBadge status={r.effective_status} /> },
        ...(canFees ? [{ header: "", cell: (r: MonthlyFee) => <div className="flex justify-end gap-1">{!["paid", "waived"].includes(r.status) && <Button size="sm" onClick={() => setPay(r)}><Banknote className="h-3.5 w-3.5" />Pay</Button>}{r.status === "pending" && Number(r.amount_paid) === 0 && <Button size="sm" variant="ghost" aria-label="Waive" onClick={() => setWaive(r)}><Ban className="h-3.5 w-3.5" /></Button>}</div> }] : [])]} /></Card></div>}
    {tab === "payments" && <PaymentsList canReverse={canFees} />}
    {tab === "plans" && <ResourcePage<{ id: string; name: string; amount: number; is_default: boolean; is_active: boolean }> cfg={{ embedded: true, title: "Fee plans", noun: "Fee plan", table: "fee_structures", orderBy: { column: "name" }, canCreate: canPlans, canEdit: canPlans,
      columns: [{ header: "Plan", cell: (r) => <b>{r.name}</b> }, { header: "Monthly amount", cell: (r) => fmtMVR(r.amount), align: "right" }, { header: "Default", cell: (r) => (r.is_default ? <StatusBadge status="active" /> : "—") }, { header: "Status", cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} /> }],
      fields: [{ name: "name", label: "Plan name", required: true, placeholder: "e.g. Standard, Sibling discount" }, { name: "amount", label: "Monthly amount (MVR)", type: "number", required: true, min: 0 }, { name: "is_default", label: "Default fee for all children without a plan", type: "checkbox" }, { name: "is_active", label: "Active", type: "checkbox", defaultValue: true }],
      emptyHint: "Create a default plan first, then generate monthly fees. Assign other plans to individual children on their profile." }} />}
    <PayDialog fee={pay} onClose={() => setPay(null)} />
    <ConfirmDialog open={!!waive} onClose={() => setWaive(null)} title="Waive this fee?" message={waive ? `${waive.child_name} · ${fmtMonth(waive.fee_month.slice(0, 7))} · ${fmtMVR(waive.amount_due)}` : ""} askReason confirmLabel="Waive fee"
      onConfirm={async (reason) => { try { const { error } = await supabase.rpc("waive_fee", { p_fee: waive!.id, p_reason: reason }); if (error) throw error; toast("Fee waived"); qc.invalidateQueries({ queryKey: ["fees"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); } catch (e) { toast(errMsg(e), "error"); throw e; } }} />
  </div>);
}

export default function FeesPage() {
  const { roles } = useAuth(); const staff = roles.some((r) => ["super_admin", "academy_admin", "finance_officer"].includes(r));
  void Textarea; return staff ? <StaffFees /> : <ParentFees />;
}
