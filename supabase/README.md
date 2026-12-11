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

## How to change the database

One rule: **every change to the live database is a file in `migrations/`, and the file and the change go out together.**

1. Write the change as a new file, `migrations/<yyyymmddhhmmss>_<what_it_does>.sql`. Make it safe to run twice (`add column if not exists`, `create or replace`, `drop policy if exists` before `create policy`).
2. Only add. A new column must be nullable or have a default, so the app version that is live today keeps working. Removing or renaming a column takes two releases: first ship app code that no longer uses it, then drop it.
3. Apply it to the live project (Supabase connector `apply_migration`, or paste it into the SQL Editor), then run `notify pgrst, 'reload schema';` so the API sees new columns at once.
4. Only then push the app code that uses it. Database first, app second, never the other way round.
5. A new table needs row-level security switched on and policies that go through `farm_id` membership, like the existing tables. Run `audit.sql` afterwards and check the security advisors.
6. Note the change in `docs/handoff/PROGRESS.md`.

Never edit a migration that has already been applied; write a new one. Never change the database by hand without a file: that is how the June to December 2026 changes went unrecorded.

## Photos

Animal photos are files in the public Storage bucket `cattle-photos`, at `<farm_id>/<random id>.jpg`; `cattle.image` holds the public link. Rows saved before 11 December 2026 hold the picture itself as `data:` text until the app moves them (see `movePhotosToStorage` in `js/db.js`). `cattle_photo_backup` is a temporary safety copy of those older photos with no access policies; drop it once the photos are confirmed.
