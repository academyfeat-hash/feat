import * as React from "react";
import { cn } from "@/lib/utils";
import { EmptyState, Skeleton } from "@/components/ui/misc";

export interface Column<T> { header: string; cell: (row: T) => React.ReactNode; className?: string; hideBelow?: "sm" | "md" | "lg"; align?: "right" | "center" }
const hide = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" };

export function DataTable<T>({ columns, rows, loading, onRowClick, empty, rowKey }: {
  columns: Column<T>[]; rows: T[] | undefined; loading?: boolean; onRowClick?: (r: T) => void; empty?: React.ReactNode; rowKey: (r: T) => string;
}) {
  if (loading) return <div className="space-y-2 p-4">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-11" />)}</div>;
  if (!rows?.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            {columns.map((c, i) => <th key={i} className={cn("px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground", c.hideBelow && hide[c.hideBelow], c.align === "right" && "text-right", c.align === "center" && "text-center", c.className)}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cn("border-b last:border-0 transition-colors duration-150", onRowClick && "cursor-pointer hover:bg-secondary/60")}>
              {columns.map((c, i) => <td key={i} className={cn("px-4 py-3 align-middle", c.hideBelow && hide[c.hideBelow], c.align === "right" && "text-right tnum", c.align === "center" && "text-center", c.className)}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
