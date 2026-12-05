# Database

The Supabase database is set up by running SQL in the Supabase SQL Editor.

- `migrations/` — scripts to run, in date order.
- `history/` — the two original scripts (`001_setup.sql`, `002_multi_user_farms.sql`), restored from git history for reference.
- `audit.sql` — read-only queries that list the live policies, functions and views.

## The live database differs from `history/`

Between June and December 2026 the SQL files were deleted and `*.sql` was in `.gitignore`, so changes made then were never recorded. The live database was audited on 5 December 2026. Differences found:

- `user_id` on `cattle`, `cattle_history`, `paddocks`, `tasks` and `settings` is nullable (the app no longer sends it).
- `handle_new_user` only creates the profile row; it does not create a farm.
- An `is_superadmin()` helper exists and the superadmin policies on `profiles` use it.
- A `find_user_by_email(text)` function and a `farm_members_with_profiles` view exist.

## Problems found in the audit (all fixed by `migrations/20261205120000_security_fixes.sql`)

1. Any signed-in user could set their own `global_role` to `superadmin`.
2. `farm_members_with_profiles` skipped row-level security, so anyone could list every farm's members and names.
3. `find_user_by_email` could be called by anyone, signed in or not.
4. Creating a farm at signup failed, because the policies reject both steps for someone who is not yet a member.
5. Farm owners could not delete their own farm (typo in the policy).
6. `tasks` had no `category` column.

Row-level security is switched on for every table, and there was exactly one superadmin.
