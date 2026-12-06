# FEAT Sports Academy Management System

Production-oriented PWA for running a sports academy: children registry, practice and prayer attendance, coach punch in/out, EXCO governance, work plans, activities, players, tournaments, FEAT Fiesta, finance, monthly fees, announcements and reports.

**Stack:** React 18 + TypeScript + Vite + Tailwind · TanStack Query · React Hook Form + Zod · Supabase (Postgres, Auth, Storage, RLS, Edge Functions) · Vercel.

## Security model (read this first)
- **All permissions are enforced in Postgres (RLS + SECURITY DEFINER RPCs)**, never only in the UI. Hiding a menu item is cosmetic.
- The browser only ever holds the **anon key**. The service-role key exists only inside the `admin-create-user` Edge Function (Supabase injects it).
- Parents see only their linked children; coaches only their assigned children/groups; EXCO documents and minutes only to EXCO/admins; finance only to finance officers/admins (EXCO read-only).
- Finance rows are never deleted: a trigger blocks DELETE/UPDATE. Corrections are reversals (contra row + reason). Everything sensitive is written to an append-only `audit_logs`.
- Duplicates are impossible at DB level: unique `(session_id, child_id)`, `(child_id, prayer_id, prayer_date)`, `(child_id, fee_month)`, one open punch per coach.
- The last super admin cannot be removed or demoted.

## Roles
`super_admin`, `academy_admin`, `exco_member`, `coach`, `imam`, `parent`, `finance_officer`. Super admin passes every check.

## Quick start
```bash
npm install
cp .env.example .env      # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
npm run typecheck && npm run build
```
Database, auth, storage, edge function, first admin, GitHub and Vercel steps: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.
Manual test script: **[docs/TESTING.md](docs/TESTING.md)**. Build status: **[PROGRESS.md](PROGRESS.md)**.

## Project layout
```
src/  components/ layouts/ pages/<module>/ contexts/ hooks/ integrations/supabase/ lib/ types/
supabase/migrations/   8 ordered SQL files (schema, functions, RLS, RPC, storage + seed)
supabase/functions/    admin-create-user (service-role, super-admin only)
supabase/seed/         make_super_admin.sql
supabase/tests/        RLS / business-rule assertions (plain Postgres)
```

## Design decisions worth knowing
- Imam and finance officers can read the children list (needed for prayer attendance and fee collection); they cannot see EXCO or (imam) finance data.
- **No public sign-up.** A Super Admin creates staff accounts (academy admin, accounts/finance officer, coach, imam, EXCO) in Settings → Users. Academy admins register children and add parent accounts (linked to their children); they cannot create staff or change roles. Both go through the `admin-create-user` Edge Function, which enforces this server-side.
- Punching in/out requires a connection so timestamps are server-accurate. Attendance and prayer marking work offline: submissions queue in IndexedDB, sync automatically, and server rejections stay visible (never silently dropped).
- Attendance can be edited only within `edit_window_days` (default 2, Settings) by coaches; admins can always correct.
- Time zone is `Indian/Maldives`; currency MVR. Both are settings, not hardcoded in queries.
- UI primitives are small shadcn-style components (cva + tailwind-merge) rather than Radix, to keep the bundle light.
