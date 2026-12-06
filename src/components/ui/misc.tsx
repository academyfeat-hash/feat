import * as React from "react";
import { Loader2, Inbox } from "lucide-react";
import { cn, initials } from "@/lib/utils";

const tones: Record<string, string> = {
  green: "bg-success/12 text-success", red: "bg-destructive/10 text-destructive", amber: "bg-warning/15 text-warning",
  blue: "bg-navy-100 text-navy-700", gray: "bg-muted text-muted-foreground", navy: "bg-primary text-primary-foreground",
};
export function Badge({ tone = "gray", className, children }: { tone?: keyof typeof tones | string; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone] ?? tones.gray, className)}>{children}</span>;
}

const STATUS_TONE: Record<string, string> = {
  present: "green", paid: "green", active: "green", completed: "green", open: "green", valid: "green", posted: "green", accepted: "green", played: "green", done: "green",
  absent: "red", overdue: "red", suspended: "red", cancelled: "red", delayed: "red", rejected: "red", reversed: "red", resigned: "red",
  late: "amber", partially_paid: "amber", pending: "amber", in_progress: "amber", apology: "amber", ongoing: "amber", scheduled: "blue",
  excused: "blue", waived: "blue", graduated: "blue", planned: "blue", linked: "blue", applied: "blue", shortlisted: "blue", not_started: "gray", inactive: "gray", closed: "gray", archived: "gray",
};
export const StatusBadge = ({ status }: { status: string }) => (
  <Badge tone={STATUS_TONE[status] ?? "gray"}>{status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}</Badge>
);

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn("h-5 w-5 animate-spin text-muted-foreground", className)} />;
export const PageLoader = () => <div className="flex h-48 items-center justify-center"><Spinner className="h-7 w-7" /></div>;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-lg bg-muted", className)} />;

export function EmptyState({ title, hint, action, icon: Icon = Inbox }: { title: string; hint?: string; action?: React.ReactNode; icon?: React.ElementType }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="rounded-full bg-secondary p-3"><Icon className="h-6 w-6 text-muted-foreground" /></div>
      <p className="font-semibold">{title}</p>{hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}{action}
    </div>
  );
}

export function Avatar({ name, src, size = 40, className }: { name?: string | null; src?: string | null; size?: number; className?: string }) {
  return src ? <img src={src} alt={name ?? ""} style={{ width: size, height: size }} className={cn("shrink-0 rounded-full object-cover", className)} />
    : <div style={{ width: size, height: size, fontSize: size * 0.38 }} className={cn("flex shrink-0 items-center justify-center rounded-full bg-navy-100 font-semibold text-navy-700", className)}>{initials(name)}</div>;
}

export function Tabs({ tabs, value, onChange }: { tabs: { value: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-secondary p-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cn("press whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-semibold", value === t.value ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {t.label}{t.count != null && <span className="ml-1.5 text-xs opacity-70">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="font-display text-3xl font-bold uppercase tracking-wide text-primary">{title}</h1>{description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, tone = "navy", hint, to }: { label: string; value: React.ReactNode; icon: React.ElementType; tone?: "navy" | "amber" | "green" | "red" | "blue"; hint?: string; to?: string }) {
  const t = { navy: "bg-navy-100 text-navy-700", amber: "bg-accent/20 text-warning", green: "bg-success/12 text-success", red: "bg-destructive/10 text-destructive", blue: "bg-navy-50 text-navy-500" }[tone];
  const inner = (
    <div className="surface press flex items-center gap-4 p-4">
      <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", t)}><Icon className="h-5 w-5" /></div>
      <div className="min-w-0"><p className="tnum truncate text-2xl font-bold leading-none">{value}</p><p className="mt-1 truncate text-xs font-medium text-muted-foreground">{label}</p>{hint && <p className="truncate text-[11px] text-muted-foreground/80">{hint}</p>}</div>
    </div>
  );
  return to ? <a href={to} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">{inner}</a> : inner;
}
