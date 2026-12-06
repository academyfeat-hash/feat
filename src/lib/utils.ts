import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, parseISO, differenceInYears } from "date-fns";

export const cn = (...i: ClassValue[]) => twMerge(clsx(i));

export const DEFAULT_TZ = "Indian/Maldives";

/** YYYY-MM-DD for "today" in the academy's time zone (not the device's). */
export function todayStr(tz: string = DEFAULT_TZ, d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export const monthStr = (tz?: string) => todayStr(tz).slice(0, 7); // YYYY-MM
export const monthStart = (ym: string) => `${ym}-01`;
export function monthEnd(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return todayStr("UTC", new Date(Date.UTC(y, m, 0)));
}
export function daysInMonth(ym: string) { const [y, m] = ym.split("-").map(Number); return new Date(y, m, 0).getDate(); }

export function fmtDate(d?: string | null, f = "dd MMM yyyy") {
  if (!d) return "—";
  try { return format(parseISO(d), f); } catch { return d; }
}
export function fmtDateTime(d?: string | null, tz: string = DEFAULT_TZ) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(d));
}
export function fmtTime(d?: string | null, tz: string = DEFAULT_TZ) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(d));
}
export function fmtMonth(ym: string) { try { return format(parseISO(ym + "-01"), "MMMM yyyy"); } catch { return ym; } }
export function age(dob?: string | null) { return dob ? differenceInYears(new Date(), parseISO(dob)) : null; }

export function fmtMVR(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  return "MVR " + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function fmtDuration(mins?: number | null) {
  if (mins == null) return "—";
  const h = Math.floor(mins / 60), m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}
export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
export const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const initials = (n?: string | null) => (n ?? "?").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");

/** Convert Supabase/Postgres errors into short, human messages. */
export function errMsg(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/duplicate key|unique constraint/i.test(m)) return "This record already exists.";
  if (/row-level security/i.test(m)) return "You don't have permission to do that.";
  if (/permission denied/i.test(m)) return "You don't have permission to do that.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Network problem — please check your connection.";
  return m;
}
export const isNetworkError = (e: unknown) => /Failed to fetch|NetworkError|Load failed|network/i.test((e as { message?: string })?.message ?? String(e));

/** ISO timestamp -> "YYYY-MM-DDTHH:mm" wall-clock in the academy time zone (for <input type=datetime-local>) */
export function toLocalInput(iso: string | null | undefined, tz: string = DEFAULT_TZ) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(" ", "T");
}
/** "YYYY-MM-DDTHH:mm" interpreted in the academy time zone -> ISO string */
export function fromLocalInput(v: string, tz: string = DEFAULT_TZ) {
  if (!v) return null;
  const guess = new Date(v + ":00Z"); const shown = toLocalInput(guess.toISOString(), tz);
  return new Date(guess.getTime() - (new Date(shown + ":00Z").getTime() - guess.getTime())).toISOString();
}
