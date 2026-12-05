# 03 — Data model and database hardening

**Goal**
Make the database hold the herd correctly: real links between records, real dates, photos stored as files, and writes that either fully happen or do not happen.

**Why it matters**
Today an animal is identified by its ear-tag text everywhere. Rename a tag and the pedigree, paddock and task links break. Photos are stored as text inside each cattle row, so every screen refresh downloads every photo. These are the things that will hurt once a farm has real history in the app.

**Current state** (live schema audited 5 December 2026; see `supabase/README.md`)
- `cattle.dam`, `cattle.sire` and `cattle.pasture` are free text holding a tag or a paddock id. `tasks.cattle_tag` is free text.
- `cattle.dob`, `expected_calving_date`, `purchase_date`, `sale_date`, `cattle_history.date` and `tasks.due_date` are `TEXT`. Empty strings are stored for "no date".
- `cattle.image` holds a base64 JPEG data URL. `getAllCattle()` selects `*`, so every load pulls every photo (`js/db.js`, `getAllCattle`).
- Renaming a tag is delete-then-insert in the app (`js/app.js`, cattle form submit handler). Members cannot delete cattle, so for them a rename creates a duplicate.
- `savePaddocks()` deletes every paddock on the farm and re-inserts the list (`js/db.js`, `savePaddocks`). Two people editing paddocks will overwrite each other, and a failed insert leaves the farm with no paddocks.
- Saving a cow is two round trips (cattle upsert, then history insert) with no transaction.
- Legacy `user_id` columns remain on `cattle`, `cattle_history`, `paddocks`, `tasks`, `settings`. `profiles.farm_name` is a leftover from before farms existed.
- `SECURITY DEFINER` functions `is_superadmin`, `user_has_farm_access`, `user_is_farm_admin`, `handle_new_user` do not set `search_path`.
- A superadmin can read and edit every farm. Farmers are not told this anywhere.
- Team invites only work for people who already have an account.

## Tasks

### DATA-01 Move photos to Supabase Storage
- **What to change:** Create a private bucket (for example `cattle-photos`) with objects stored under `<farm_id>/<cattle_id>.jpg`. Add storage policies using `user_has_farm_access` on the first path segment. Change the upload path in the app to upload the compressed blob and store only the object path in `cattle.image`. Show photos through short-lived signed URLs (or a small cached lookup). Write a one-off script that moves existing base64 photos into the bucket. Stop selecting `image` in list queries until it is a path.
- **Files:** `supabase/migrations/*`, `js/db.js` (`getAllCattle`, `saveCow`, `_appFormatToDbRow`, `compressImage`), `js/app.js` (photo preview and every `cow.image` use)
- **Done when:** A herd of 50 animals with photos loads with no base64 in the network response for the cattle query, photos display for members of the farm, and a member of another farm gets a 4xx on the object URL.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** TOOL-03

### DATA-02 Give animals a stable id and link by id
- **What to change:** Expose `cattle.id` (UUID, generated in the browser so it also works offline later) through the app format. Add `dam_id`, `sire_id` (references `cattle.id`, `ON DELETE SET NULL`), `paddock_ref` (references `paddocks.id`) and `tasks.cattle_id`. Backfill from the existing text columns, matching within the same farm. Keep the text columns until the app is switched over, then drop them in a later migration. Tag rename becomes a plain update.
- **Files:** `supabase/migrations/*`, `js/db.js`, `js/app.js` (pedigree, selectors, relocation, task target, CSV import/export still uses tags for people)
- **Done when:** Renaming a tag keeps its pedigree links, paddock, tasks and history, for a user with role `member`. CSV export and import still round-trip by tag.
- **Size:** L
- **Suggested model:** opus for the migration design, sonnet to implement
- **Depends on:** TOOL-03, BUG tasks in brief 05 that touch the same handlers

### DATA-03 Real date and number types
- **What to change:** Convert the date columns to `DATE` (empty string and unparseable values become `NULL`; list any rows that fail before converting). Add check constraints: `gender`, `status` and task `status` limited to the values the app offers; prices not negative. Update `_appFormatToDbRow` to send `null`, not `''`.
- **Files:** `supabase/migrations/*`, `js/db.js`
- **Done when:** Inserting `dob = 'banana'` through the API is rejected, and existing data is unchanged apart from `''` becoming `NULL`.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** TOOL-03

### DATA-04 Save paddocks one at a time
> Tracked as **BUG-03** in brief 05 (same work). Do it there; this entry is kept for context and is not in the tracker.
- **What to change:** Replace delete-all-then-insert with upsert of the paddock being saved and a delete of only the paddock being removed. Keep the "cannot delete while cattle are assigned" rule, and enforce it in the database too once DATA-02 lands.
- **Files:** `js/db.js` (`savePaddocks`), `js/app.js` (paddock form and delete handlers)
- **Done when:** Two browser sessions editing different paddocks on the same farm both keep their changes.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### DATA-05 Make multi-step writes atomic
> BUG-04 in brief 05 covers the stale-edit half of this. Do BUG-04 first.
- **What to change:** Add database functions for the writes that touch more than one table (save animal with new history entries; complete task and log the health entry; relocate animal and log the move). Call them from `db.js` instead of chaining requests. Add an `updated_at` trigger on `cattle` and reject an update whose `updated_at` is older than the row's, so a stale tab cannot silently overwrite newer data.
- **Files:** `supabase/migrations/*`, `js/db.js`
- **Done when:** Killing the network between the two steps cannot leave a moved animal without its history entry, and a stale edit shows "this animal was changed by someone else, reload".
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** DATA-02

### DATA-06 Invitations for people without an account
- **What to change:** Add a `farm_invites` table (farm, email, role, invited_by, token, expires_at, accepted_at). Inviting an email with no account creates an invite; on signup or sign-in, pending invites for that email are shown and can be accepted. Remove the need for `find_user_by_email` from the browser.
- **Files:** `supabase/migrations/*`, `js/db.js`, `js/app.js` (team members card, post-login flow)
- **Done when:** An owner can invite an address that has never signed up, and that person ends up on the farm after creating an account.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** REL-04

### DATA-07 Clean up leftovers and harden functions
- **What to change:** Drop the unused `user_id` columns and `profiles.farm_name` once nothing reads them (the `farm_members_with_profiles` view reads `farm_name`; change it first). Add `SET search_path = public` to every `SECURITY DEFINER` function. Run Supabase's security and performance advisors and fix what they flag. Add indexes on `farm_id` for every data table if missing.
- **Files:** `supabase/migrations/*`
- **Done when:** The advisors report no security warnings, and the app works end to end.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** TOOL-03

### DATA-08 Auth settings review
- **What to change:** In Supabase Auth settings check and record: email confirmation on, minimum password length, leaked-password protection, rate limits, allowed redirect URLs (production and previews only), and the email templates (they still use Supabase defaults). Owner decides each.
- **Files:** `supabase/README.md`
- **Done when:** The chosen settings are written down and match the dashboard.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** TOOL-08

### DATA-09 Superadmin access: limit it and disclose it
- **What to change:** Decide with the owner how support access should work. Recommended: the superadmin cannot read farm data by default; a farm owner grants time-limited support access from Settings, and each access is logged in a table the farm owner can see. At minimum, state in the app and in the privacy notice (brief 08) that the operator can access farm data for support.
- **Files:** `supabase/migrations/*`, `js/app.js` (admin panel, settings), docs
- **Done when:** The owner has chosen, and the behaviour and the wording shown to farmers match.
- **Size:** M
- **Suggested model:** opus for the decision, sonnet to implement
- **Depends on:** none. Owner decision.

### DATA-10 Backups a farmer can rely on
> Tracked as **BUG-11** in brief 05 (same work). Do it there; this entry is kept for context and is not in the tracker.
- **What to change:** The JSON export misses paddocks and settings (check `exportHerdToJSON` in `js/app.js`). Make the JSON backup complete (cattle, history, tasks, paddocks, settings, photos as paths) and make restore read all of it. Record what Supabase's own backups cover on the current plan.
- **Files:** `js/app.js`, `supabase/README.md`
- **Done when:** Export from farm A, restore into empty farm B, and the two farms match apart from ids.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

## Out of scope
Offline sync design (brief 04), new record types such as weights and calvings (brief 07).

## How to verify the whole brief
Run the REL-03 checklist again after each task. Then: rename a tag as a `member`, edit paddocks from two sessions, and load a 50-animal herd on a throttled connection.
