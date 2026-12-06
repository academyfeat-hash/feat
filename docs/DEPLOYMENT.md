# Deployment guide

## 1. Supabase project
1. Create a project at supabase.com. Note **Project URL**, **anon key** (Settings → API) and the **project ref**.
2. Apply the migrations **in order**, either:
   - Dashboard → SQL Editor: paste and run `supabase/migrations/20260101000001…` through `…0008…`; or
   - CLI: `npm i -g supabase && supabase login && supabase link --project-ref <ref> && supabase db push`.
3. Migration 7 creates the private storage buckets (`child-photos`, `exco-documents`, `finance-docs`, `academy-media`) with their policies and seeds settings, prayer sessions and expense categories. Confirm under Storage that all four exist and are **not public**.

## 2. Auth configuration (Dashboard → Authentication)
- Providers → Email: enabled. **Disable "Allow new users to sign up"** (accounts are created by admins).
- URL Configuration: Site URL = your Vercel URL; add `https://<your-domain>/reset-password` and `http://localhost:5173/reset-password` to Redirect URLs.
- Optional: configure SMTP for password-reset e-mails (the built-in sender is rate limited).

## 3. First super admin
1. Authentication → Users → **Add user** (e-mail + password, tick auto-confirm).
2. SQL Editor: edit the e-mail in `supabase/seed/make_super_admin.sql` and run it.
3. Sign in to the app. Create everyone else from **Settings → Users**.

## 4. Edge function (user creation)
```bash
supabase functions deploy admin-create-user
```
`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically; do not add the service-role key anywhere else. The function refuses anyone who is not a super admin.

## 5. Role assignment
Super Admin: any role. Academy admin: Settings → Users → **Add parent** only (link the child on creation).
Settings → Users → create user → choose role(s). Extra setup:
- **Coach**: also creates a coach record; assign children/groups in Coaches & Groups.
- **Parent**: pick the linked children when creating the user (one parent can have many children; link more from the child profile).
- **EXCO member**: also add them under EXCO → Members.

## 6. GitHub (manual)
```bash
git init && git add . && git commit -m "FEAT Academy"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
`.env` is git-ignored; never commit it.

## 7. Vercel
1. Import the GitHub repo. Framework preset: **Vite**. Build `npm run build`, output `dist`.
2. Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
3. Deploy. `vercel.json` already handles SPA routing and security headers.
4. Add the Vercel domain to Supabase Auth redirect URLs (step 2).

## 8. Install as an app
Open the site on a phone → "Add to Home Screen". Attendance marked offline syncs when the connection returns (a banner shows pending/failed items).

## 9. Backups & operations
Enable daily backups / PITR in Supabase (paid plans). Review `audit_logs` (Settings → Audit log) for sensitive changes.

## Hosted project already provisioned
Project ref `fppuqirzyekqfzlspafh` (ap-south-1) has migrations 1–8 applied and `admin-create-user` deployed. URL: `https://fppuqirzyekqfzlspafh.supabase.co`. Remaining manual steps: create the first user, run `make_super_admin.sql`, set Auth redirect URLs and disable public sign-ups, then set the two `VITE_` variables in Vercel.
