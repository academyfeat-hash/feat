import { LayoutDashboard, Users, ClipboardCheck, Timer, MoonStar, Landmark, Target, CalendarHeart, Trophy, PartyPopper, Wallet, Receipt, Megaphone, BarChart3, Settings, GraduationCap, UserCog, Dumbbell, Star, type LucideIcon } from "lucide-react";
import type { AppRole } from "@/types";

export interface NavItem { to: string; label: string; icon: LucideIcon; roles: AppRole[] | "all"; mobile?: boolean; group: string }
const ADMIN: AppRole[] = ["super_admin", "academy_admin"];

export const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, roles: "all", mobile: true, group: "Overview" },
  { to: "/children", label: "Children", icon: Users, roles: [...ADMIN, "coach", "imam", "finance_officer", "parent"], mobile: true, group: "Academy" },
  { to: "/attendance", label: "Practice Attendance", icon: ClipboardCheck, roles: [...ADMIN, "coach", "parent"], mobile: true, group: "Academy" },
  { to: "/punch", label: "Coach Punch", icon: Timer, roles: ["coach"], mobile: true, group: "Academy" },
  { to: "/coaches", label: "Coaches & Groups", icon: Dumbbell, roles: ADMIN, group: "Academy" },
  { to: "/prayer", label: "Prayer Attendance", icon: MoonStar, roles: [...ADMIN, "imam", "coach", "parent"], mobile: true, group: "Academy" },
  { to: "/players", label: "Players", icon: GraduationCap, roles: [...ADMIN, "coach", "parent"], group: "Development" },
  { to: "/opportunities", label: "Opportunities", icon: Star, roles: [...ADMIN, "coach", "parent", "imam", "exco_member", "finance_officer"], group: "Development" },
  { to: "/activities", label: "Activities", icon: CalendarHeart, roles: [...ADMIN, "coach", "exco_member", "imam", "finance_officer"], group: "Development" },
  { to: "/tournaments", label: "FEAT Tournaments", icon: Trophy, roles: [...ADMIN, "coach", "exco_member", "imam", "finance_officer", "parent"], group: "Events" },
  { to: "/fiesta", label: "FEAT Fiesta", icon: PartyPopper, roles: [...ADMIN, "coach", "exco_member", "imam", "finance_officer", "parent"], group: "Events" },
  { to: "/exco", label: "EXCO", icon: Landmark, roles: [...ADMIN, "exco_member"], group: "Governance" },
  { to: "/work-plans", label: "Work Plans", icon: Target, roles: [...ADMIN, "exco_member"], group: "Governance" },
  { to: "/fees", label: "Monthly Fees", icon: Receipt, roles: [...ADMIN, "finance_officer", "parent"], mobile: true, group: "Finance" },
  { to: "/finance", label: "Finance", icon: Wallet, roles: [...ADMIN, "finance_officer"], group: "Finance" },
  { to: "/announcements", label: "Announcements", icon: Megaphone, roles: "all", group: "Communication" },
  { to: "/reports", label: "Reports", icon: BarChart3, roles: [...ADMIN, "coach", "imam", "exco_member", "finance_officer"], group: "Insights" },
  { to: "/settings", label: "Settings & Users", icon: Settings, roles: ADMIN, group: "System" },
  { to: "/account", label: "My Account", icon: UserCog, roles: "all", group: "System" },
];

export function navFor(roles: AppRole[]) {
  const isSuper = roles.includes("super_admin");
  return NAV.filter((n) => n.roles === "all" || isSuper || n.roles.some((r) => roles.includes(r)));
}
export const canAccess = (path: string, roles: AppRole[]) => {
  const item = [...NAV].sort((a, b) => b.to.length - a.to.length).find((n) => n.to === "/" ? path === "/" : path.startsWith(n.to));
  if (!item) return true;
  return item.roles === "all" || roles.includes("super_admin") || item.roles.some((r) => roles.includes(r));
};
