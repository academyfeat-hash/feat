import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea, FormField } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { DataTable, type Column } from "@/components/DataTable";
import { exportPdf, exportXlsx, type ExportRow } from "@/lib/export";
import { errMsg, fromLocalInput, toLocalInput } from "@/lib/utils";

export interface FieldDef {
  name: string; label: string; type?: "text" | "textarea" | "number" | "date" | "time" | "datetime-local" | "select" | "email" | "tel" | "checkbox" | "month";
  required?: boolean; options?: { value: string; label: string }[];
  optionsQuery?: { table: string; label: string; value?: string; orderBy?: string; eq?: [string, string | boolean] };
  placeholder?: string; hint?: string; full?: boolean; defaultValue?: string | boolean; step?: string; min?: number; max?: number;
  /** include only when creating (e.g. ids that must not change) */ createOnly?: boolean;
}
export interface ResourceConfig<T extends { id: string }> {
  title: string; noun: string; description?: string; table: string; select?: string; orderBy?: { column: string; ascending?: boolean };
  columns: Column<T>[]; fields: FieldDef[]; canCreate?: boolean; canEdit?: boolean | ((r: T) => boolean);
  createdByField?: string; searchText?: (r: T) => string; onRowClick?: (r: T) => void; rowActions?: (r: T, reload: () => void) => React.ReactNode;
  filters?: { label: string; options: { value: string; label: string }[]; apply: (r: T, v: string) => boolean }[];
  beforeSave?: (values: Record<string, unknown>, row?: T) => Record<string, unknown>;
  renderEditExtra?: (row: T) => React.ReactNode; embedded?: boolean; extraActions?: React.ReactNode;
  exportName?: string; exportRow?: (r: T) => ExportRow; fixedValues?: Record<string, unknown>; filterQuery?: (q: any) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  queryKeyExtra?: unknown[]; emptyHint?: string; dialogWide?: boolean; autoOpenNew?: boolean;
}

function OptionsSelect({ f, reg, error }: { f: FieldDef; reg: ReturnType<typeof useForm>["register"]; error?: string }) {
  const oq = f.optionsQuery;
  const { data } = useQuery({ queryKey: ["opt", oq?.table, oq?.label, oq?.eq], enabled: !!oq, staleTime: 60_000, queryFn: async () => {
    let q = supabase.from(oq!.table).select(`${oq!.value ?? "id"}, ${oq!.label}`).order(oq!.orderBy ?? oq!.label); if (oq!.eq) q = q.eq(oq!.eq[0], oq!.eq[1]); return ((await q).data ?? []) as unknown as Record<string, string>[];
  } });
  const opts = f.options ?? (data ?? []).map((r) => ({ value: r[oq!.value ?? "id"], label: r[oq!.label] }));
  return <FormField label={f.label} required={f.required} hint={f.hint} error={error} className={f.full ? "sm:col-span-2" : ""}><Select aria-invalid={!!error} {...reg(f.name)}><option value="">{f.required ? "Select…" : "— None —"}</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></FormField>;
}

export function ResourceDialog<T extends { id: string }>({ cfg, open, onClose, row, onSaved }: { cfg: ResourceConfig<T>; open: boolean; onClose: () => void; row?: T | null; onSaved: () => void }) {
  const { user } = useAuth(); const { tz, today } = useSettings(); const { toast } = useToast();
  const fields = cfg.fields.filter((f) => !f.createOnly || !row);
  const schema = React.useMemo(() => z.object(Object.fromEntries(fields.map((f) => {
    if (f.type === "checkbox") return [f.name, z.boolean()];
    let s: z.ZodType<string> = z.string();
    if (f.type === "email") s = s.refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Invalid e-mail");
    if (f.type === "number") s = s.refine((v) => v === "" || (!isNaN(Number(v)) && (f.min == null || Number(v) >= f.min) && (f.max == null || Number(v) <= f.max)), f.min != null && f.max != null ? `Enter a number between ${f.min} and ${f.max}` : f.min != null ? `Must be at least ${f.min}` : "Enter a number");
    if (f.required) s = s.refine((v) => v.trim() !== "", `${f.label} is required`);
    return [f.name, s];
  }))), [fields.map((f) => f.name).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const initial = React.useCallback(() => Object.fromEntries(fields.map((f) => {
    const raw = row ? (row as Record<string, unknown>)[f.name] : f.defaultValue ?? (f.type === "date" && f.required ? today() : f.type === "checkbox" ? false : "");
    if (f.type === "checkbox") return [f.name, Boolean(raw)];
    if (raw == null) return [f.name, ""]; if (f.type === "datetime-local") return [f.name, toLocalInput(String(raw), tz)];
    if (f.type === "date") return [f.name, String(raw).slice(0, 10)]; if (f.type === "month") return [f.name, String(raw).slice(0, 7)];
    if (f.type === "time") return [f.name, String(raw).slice(0, 5)]; return [f.name, String(raw)];
  })), [row, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<Record<string, string | boolean>>({ resolver: zodResolver(schema) as never, defaultValues: initial() });
  React.useEffect(() => { if (open) reset(initial()); }, [open, row]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(v: Record<string, string | boolean>) {
    let payload: Record<string, unknown> = { ...(cfg.fixedValues ?? {}) };
    for (const f of fields) {
      const val = v[f.name];
      if (f.type === "checkbox") payload[f.name] = !!val;
      else if (f.type === "number") payload[f.name] = val === "" ? null : Number(val);
      else if (f.type === "datetime-local") payload[f.name] = fromLocalInput(String(val), tz);
      else if (f.type === "month") payload[f.name] = val ? `${val}-01` : null;
      else payload[f.name] = String(val).trim() === "" ? null : String(val).trim();
    }
    if (cfg.beforeSave) payload = cfg.beforeSave(payload, row ?? undefined);
    try {
      if (row) { const { error } = await supabase.from(cfg.table).update(payload).eq("id", row.id); if (error) throw error; }
      else { if (cfg.createdByField) payload[cfg.createdByField] = user!.id; const { error } = await supabase.from(cfg.table).insert(payload); if (error) throw error; }
      toast(`${cfg.noun} ${row ? "updated" : "created"}`); onSaved(); onClose();
    } catch (e) { toast(errMsg(e), "error"); }
  }
  const textCols = fields.filter((f) => f.type === "textarea").length;
  void textCols;
  return (
    <Dialog open={open} onClose={onClose} title={`${row ? "Edit" : "New"} ${cfg.noun.toLowerCase()}`} className={cfg.dialogWide ? "sm:max-w-3xl" : "sm:max-w-xl"}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(submit)}>{row ? "Save changes" : "Create"}</Button></>}>
      <form onSubmit={handleSubmit(submit)} noValidate className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const err = errors[f.name]?.message as string | undefined; const span = f.full || f.type === "textarea" ? "sm:col-span-2" : "";
          if (f.type === "select") return <OptionsSelect key={f.name} f={f} reg={register as never} error={err} />;
          if (f.type === "checkbox") return <label key={f.name} className={`flex items-center gap-2.5 text-sm font-medium ${span}`}><input type="checkbox" className="h-5 w-5 rounded accent-[hsl(var(--primary))]" {...register(f.name)} />{f.label}</label>;
          return <FormField key={f.name} label={f.label} required={f.required} hint={f.hint} error={err} className={span}>
            {f.type === "textarea" ? <Textarea aria-invalid={!!err} placeholder={f.placeholder} {...register(f.name)} />
              : <Input aria-invalid={!!err} type={f.type ?? "text"} step={f.type === "number" ? f.step ?? "any" : undefined} inputMode={f.type === "number" ? "decimal" : undefined} placeholder={f.placeholder} {...register(f.name)} />}</FormField>;
        })}
        <button type="submit" className="hidden" />
      </form>
      {row && cfg.renderEditExtra && <div className="mt-5 border-t pt-4">{cfg.renderEditExtra(row)}</div>}
    </Dialog>
  );
}

export default function ResourcePage<T extends { id: string }>({ cfg }: { cfg: ResourceConfig<T> }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const [q, setQ] = React.useState(""); const [fv, setFv] = React.useState<string[]>([]); const [dlg, setDlg] = React.useState<{ open: boolean; row?: T | null }>({ open: !!cfg.autoOpenNew });
  const key = [cfg.table, cfg.select, ...(cfg.queryKeyExtra ?? [])];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: async () => {
    let query = supabase.from(cfg.table).select(cfg.select ?? "*"); if (cfg.filterQuery) query = cfg.filterQuery(query);
    if (cfg.orderBy) query = query.order(cfg.orderBy.column, { ascending: cfg.orderBy.ascending ?? true });
    const { data, error } = await query; if (error) throw error; return data as unknown as T[];
  } });
  React.useEffect(() => { if (error) toast(errMsg(error), "error"); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = () => { qc.invalidateQueries({ queryKey: [cfg.table] }); qc.invalidateQueries({ queryKey: ["opt"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); };
  const rows = (data ?? []).filter((r) => { if (q && !(cfg.searchText?.(r) ?? JSON.stringify(r)).toLowerCase().includes(q.toLowerCase())) return false; return (cfg.filters ?? []).every((f, i) => !fv[i] || f.apply(r, fv[i])); });
  const editable = (r: T) => (typeof cfg.canEdit === "function" ? cfg.canEdit(r) : cfg.canEdit !== false);
  const cols: Column<T>[] = [...cfg.columns, ...(cfg.rowActions || (cfg.canEdit !== false && !cfg.onRowClick) ? [{ header: "", className: "w-px whitespace-nowrap", cell: (r: T) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>{cfg.rowActions?.(r, reload)}{!cfg.onRowClick && editable(r) && <Button size="sm" variant="ghost" onClick={() => setDlg({ open: true, row: r })}>Edit</Button>}</div> }] : [])];
  return (
    <div>
      {!cfg.embedded && <PageHeader title={cfg.title} description={cfg.description} actions={<>{cfg.extraActions}{cfg.exportRow && <><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportXlsx(cfg.exportName ?? cfg.table, rows.map(cfg.exportRow!))}><Download className="h-4 w-4" />Excel</Button><Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportPdf(cfg.exportName ?? cfg.table, cfg.title, rows.map(cfg.exportRow!))}><Download className="h-4 w-4" />PDF</Button></>}{cfg.canCreate !== false && <Button onClick={() => setDlg({ open: true })}><Plus className="h-4 w-4" />New {cfg.noun.toLowerCase()}</Button>}</>} />}
      {cfg.embedded && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{cfg.title}</p><div className="flex gap-2">{cfg.extraActions}{cfg.exportRow && <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => exportXlsx(cfg.exportName ?? cfg.table, rows.map(cfg.exportRow!))}><Download className="h-4 w-4" />Excel</Button>}{cfg.canCreate !== false && <Button size="sm" onClick={() => setDlg({ open: true })}><Plus className="h-4 w-4" />New {cfg.noun.toLowerCase()}</Button>}</div></div>}
      {((data?.length ?? 0) > 5 || cfg.filters?.length) ? <Card className="mb-3 flex flex-wrap gap-2 p-3">
        <div className="relative min-w-48 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {cfg.filters?.map((f, i) => <Select key={f.label} className="w-44" aria-label={f.label} value={fv[i] ?? ""} onChange={(e) => setFv((s) => { const n = [...s]; n[i] = e.target.value; return n; })}><option value="">{f.label}: all</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>)}</Card> : null}
      <Card><DataTable loading={isLoading} rows={rows} rowKey={(r) => r.id} onRowClick={cfg.onRowClick ?? (cfg.canEdit !== false ? (r) => editable(r) && setDlg({ open: true, row: r }) : undefined)} columns={cols}
        empty={<EmptyState title={data?.length ? "Nothing matches your search" : `No ${cfg.noun.toLowerCase()} records yet`} hint={cfg.emptyHint} action={!data?.length && cfg.canCreate !== false ? <Button onClick={() => setDlg({ open: true })}><Plus className="h-4 w-4" />Add {cfg.noun.toLowerCase()}</Button> : undefined} />} /></Card>
      <ResourceDialog cfg={cfg} open={dlg.open} row={dlg.row} onClose={() => setDlg({ open: false })} onSaved={reload} />
    </div>
  );
}
