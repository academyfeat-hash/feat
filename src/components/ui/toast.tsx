import * as React from "react";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

type T = { id: number; kind: "success" | "error" | "info"; msg: string };
const Ctx = React.createContext<{ toast: (msg: string, kind?: T["kind"]) => void }>({ toast: () => {} });
export const useToast = () => React.useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<T[]>([]);
  const toast = React.useCallback((msg: string, kind: T["kind"] = "success") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, kind, msg }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3200);
  }, []);
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:pr-6" aria-live="polite">
        {items.map((t) => {
          const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? AlertCircle : Info;
          return (
            <div key={t.id} className={cn("pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl bg-navy-900 px-4 py-3 text-sm font-medium text-white shadow-xl")} style={{ animation: "fade-up 220ms var(--ease-out)" }}>
              <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", t.kind === "success" && "text-green-400", t.kind === "error" && "text-red-400", t.kind === "info" && "text-sky-300")} />{t.msg}
            </div>);
        })}
      </div>
    </Ctx.Provider>
  );
}
