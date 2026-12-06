import * as React from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/layouts/AppLayout";
import { PageLoader } from "@/components/ui/misc";
import { canAccess } from "@/lib/nav";
import { isConfigured } from "@/integrations/supabase/client";
import Login from "@/pages/auth/Login";
import ResetPassword from "@/pages/auth/ResetPassword";
import NoAccess from "@/pages/auth/NoAccess";
import Dashboard from "@/pages/dashboard/Dashboard";

const L = <T extends { default: React.ComponentType }>(f: () => Promise<T>) => React.lazy(f);
const Children = L(() => import("@/pages/children/ChildrenPage"));
const ChildProfile = L(() => import("@/pages/children/ChildProfile"));
const Attendance = L(() => import("@/pages/attendance/AttendancePage"));
const Punch = L(() => import("@/pages/attendance/PunchPage"));
const Coaches = L(() => import("@/pages/coaches/CoachesPage"));
const Prayer = L(() => import("@/pages/prayer/PrayerPage"));
const Players = L(() => import("@/pages/players/PlayersPage"));
const Opportunities = L(() => import("@/pages/opportunities/OpportunitiesPage"));
const Activities = L(() => import("@/pages/activities/ActivitiesPage"));
const Tournaments = L(() => import("@/pages/tournaments/TournamentsPage"));
const Fiesta = L(() => import("@/pages/fiesta/FiestaPage"));
const Exco = L(() => import("@/pages/exco/ExcoPage"));
const WorkPlans = L(() => import("@/pages/workplans/WorkPlansPage"));
const Fees = L(() => import("@/pages/fees/FeesPage"));
const Finance = L(() => import("@/pages/finance/FinancePage"));
const Announcements = L(() => import("@/pages/announcements/AnnouncementsPage"));
const Reports = L(() => import("@/pages/reports/ReportsPage"));
const Settings = L(() => import("@/pages/settings/SettingsPage"));
const Account = L(() => import("@/pages/settings/AccountPage"));

function Guard({ children }: { children: React.ReactNode }) {
  const { user, loading, roles, profile } = useAuth(); const loc = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (profile && profile.is_active === false) return <NoAccess reason="inactive" />;
  if (!roles.length) return <NoAccess reason="no-role" />;
  if (!canAccess(loc.pathname, roles)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Setup() {
  return <div className="flex min-h-screen items-center justify-center p-6"><div className="surface max-w-md p-6 text-center"><h1 className="font-display text-2xl font-bold">Supabase is not configured</h1><p className="mt-2 text-sm text-muted-foreground">Copy <code>.env.example</code> to <code>.env</code> and set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart.</p></div></div>;
}

export default function App() {
  if (!isConfigured) return <Setup />;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<Guard><AppLayout /></Guard>}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/children" element={<React.Suspense fallback={<PageLoader />}><Children /></React.Suspense>} />
        <Route path="/children/:id" element={<React.Suspense fallback={<PageLoader />}><ChildProfile /></React.Suspense>} />
        {[["attendance", Attendance], ["punch", Punch], ["coaches", Coaches], ["prayer", Prayer], ["players", Players], ["opportunities", Opportunities], ["activities", Activities], ["tournaments", Tournaments], ["tournaments/:id", Tournaments], ["fiesta", Fiesta], ["fiesta/:id", Fiesta], ["exco", Exco], ["work-plans", WorkPlans], ["fees", Fees], ["finance", Finance], ["announcements", Announcements], ["reports", Reports], ["settings", Settings], ["account", Account]].map(([p, C]) => {
          const Comp = C as React.ComponentType;
          return <Route key={p as string} path={`/${p as string}`} element={<React.Suspense fallback={<PageLoader />}><Comp /></React.Suspense>} />;
        })}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
