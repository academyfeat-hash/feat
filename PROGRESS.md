# Build progress

| Area | Status |
|---|---|
| Schema, RLS, RPCs, storage, seed, audit | Done, tested (70 assertions) |
| Auth, roles, route guards, role dashboards | Done |
| Children, practice attendance, coaches/groups, coach punch + corrections | Done |
| Prayer attendance | Done |
| EXCO (members, meetings + attendance, minutes + PDF, documents) | Done |
| Work plans (objectives, activities, outcomes, planned-vs-achieved PDF) | Done |
| Activities, players (assessments/achievements), opportunities | Done |
| Tournaments (teams, players, fixtures, results, standings, awards, report) | Done |
| FEAT Fiesta (categories, participants, schedule, results, finance link, report) | Done |
| Finance, monthly fees, receipts | Done |
| Announcements, notifications | Done |
| Reports center (PDF/Excel) | Done |
| PWA + offline attendance queue | Done |
| `tsc` strict + production build | Passing |

## Not verified
- The UI has not been exercised against a live Supabase project or in a browser here; only the database layer was run against real Postgres. Use docs/TESTING.md on staging before go-live.
- Main JS bundle is ~1 MB (300 KB gzip); further code-splitting of charts is possible.
- Push notifications are not implemented (in-app notifications only).
