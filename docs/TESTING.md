# Testing

## Automated database tests
Run against any scratch Postgres 15/16 (uses a stub of Supabase `auth`): see `supabase/tests/run_tests.sh` (edit the `psql` connection line). ~70 assertions cover parent/coach isolation, EXCO/finance separation, duplicate prevention, punch rules, fee generation/partial/full payment/reversal, immutable ledger, announcement targeting, audit immutability and last-super-admin protection.

## Manual checklist (staging project)
1. Super admin: create one user per role; a parent linked to 2 children; a coach with a group.
2. Parent: sees only own children, fees, announcements; cannot open /finance, /exco (redirects).
3. Coach: marks attendance for own group only; punch in twice → second is refused; punch out records duration.
4. Offline: switch DevTools to Offline, mark attendance → "queued"; go online → synced; mark a child twice → one row.
5. Fees: Generate month twice → no duplicates; pay partially → status partially paid; receipt prints; reverse payment → balance restored, ledger shows reversal.
6. Finance: add expense with receipt; reverse it; confirm row still exists and totals exclude it.
7. EXCO: record meeting attendance, minutes, export PDF, upload document, confirm a coach cannot read it.
8. Tournament: add 3 teams, fixtures, results → standings update (3/1/0 points, GD tie-break).
9. Reports: export PDF and Excel.
