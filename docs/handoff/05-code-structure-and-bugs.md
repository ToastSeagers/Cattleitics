# 05 — Code structure and remaining bugs

**Goal**

Fix the defects that are still in `js/app.js` and `js/db.js` after the security and data-loss pass, then move the code from two large classic scripts to small ES modules built with Vite. Pure logic (CSV, age, import merge, area) gets unit tests, and the storage layer can be tested against a fake Supabase client. Bugs come first, ordered by how likely they are to lose a farmer's data. The refactor steps follow, each leaving the app working.

**Why it matters**

Cattleitics holds the only record of a farmer's herd, pedigree and treatment history. Several screens can still destroy or silently change that record: renaming a tag, wiping the database, saving paddocks, importing a CSV, or two staff editing at once. The current structure (one 3,240 line script that re-renders everything after every save, with no tests) makes each of these fixes risky, because nothing proves that a change did not break something else.

**Current state**

Audited: `js/app.js` (3,244 lines), `js/db.js` (854), `js/mockData.js` (295). Nothing was run; every item below comes from reading the code. Items marked "needs confirming" depend on something outside these files.

Rough map of `js/app.js`:

- 1-23 globals: `db` instance, `currentCattleList/TaskList/PaddockList`, map and drawing state
- 26-68 `DOMContentLoaded` bootstrap (duplicate Supabase URL and key at 34-37, same as `db.js:12-13`)
- 73-208 auth screen show/hide and `bindAuthHandlers` (login, signup, forgot password)
- 213-301 `initializeApp` (status badge, farm switcher, onboarding check, then loads state, binds, renders)
- 306-468 onboarding: screen, map, `finishOnboarding` (356-393, which repeats the bind and render block), upload handlers
- 473-527 `parseCSVImport` and the first `parseCSVRow`
- 532-577 sign-out button, farm switcher
- 582-673 superadmin panel and `adminAccessFarm`
- 678-852 account settings, team members
- 857-885 `loadAppState` (refetches everything, falls back to `MOCK_PADDOCKS` outside cloud mode)
- 890-958 `bindViewRouting`
- 963-1129 dashboard and `toggleTaskComplete`
- 1134-1225 herd cards and filters
- 1230-1462 pastures view, Leaflet map, polygons, paddock panel
- 1467-1556 task list and filter binding
- 1561-1585 `populateFormSelectors`
- 1590-1889 `bindFormHandlers` (cow, event, task, movement, paddock submit handlers)
- 1894-2161 `bindModals` (close buttons, delete cow, delete paddock, shutdown)
- 2166-2339 cow details modal and pedigree
- 2344-2489 modal openers (cow form, event, task, relocation)
- 2494-2576 `bindDataOperations` (export, import, wipe, load mock data)
- 2583-2764 CSV and JSON export, `importDataFile`
- 2770-2886 helpers: currency, age, `esc`, `importCattle`, `escapeCSV`, second `parseCSVRow` (2870, overrides the first)
- 2894-3119 paddock form, drawing mode, `calculatePolygonAreaHectares`
- 3125-3244 manual loader (`fetch('/README.md')`) and `parseMarkdownToHTML`

`js/db.js`: 11-13 Supabase config; 35-98 mode detection and IndexedDB; 105-246 farm context; 250-329 auth; 333-497 cattle; 501-596 tasks; 600-635 paddocks; 639-680 settings; 685-769 row mapping and `_appendNewHistory`; 773-782 `exportCSV` (never called anywhere); 789-827 admin; 833-854 `compressImage`.

Other facts that shape the plan:

- No build step, no tests, no linter. `index.html:1055-1057` loads three classic scripts; supabase-js is loaded from jsDelivr at floating `@2` with no integrity hash (`index.html:11`).
- All state is module-level `let` globals, and every handler ends with `await loadAppState()` followed by 2 to 5 render calls. `renderPasturesView` tears down and rebuilds every Leaflet polygon each time.
- 7 inline `onclick=` handlers in `app.js` (610, 637, 824, 1002, 1317, 1371, and the sign-out string at 259) and 2 in `index.html` (279, 300). 34 `alert()` and `confirm()` calls.
- Dates in the cloud schema are `TEXT` and history ids are UUIDs (`supabase/history/001_setup.sql`). Real foreign keys and dates are covered by another brief.
- Already fixed on this branch and not repeated here: HTML escaping, merge import, append-only history, task mapping, performer, signup RPC, policies.
- Covered by other briefs, not repeated: offline and PWA, photos to Supabase Storage (base64 photos are re-downloaded on every `loadAppState`, which is why that brief matters), schema keys and dates, new features, UI and accessibility, user docs, removing local-server mode.

## Tasks

### BUG-01 Renaming a tag can overwrite another animal, and can lose the animal

- **What to change:** In the cow submit handler the "tag already exists" check only runs for new animals (`!originalTag`, `app.js:1604`). Scenario: edit GT002 and change its tag to GT005, which already exists. `deleteCow('GT002')` runs (1647-1649), then `saveCow` upserts on `farm_id,tag_id` and overwrites GT005's whole row and photo, with GT002's history merged in. Second scenario: the delete succeeds and the save then fails (network drop, validation): the animal and, in cloud mode, its history (`ON DELETE CASCADE`) are gone, and there is no try/catch (see BUG-07). Fix: (1) reject the submit if `tagId !== originalTag` and the new tag exists. (2) Do the rename as one operation: add `db.renameCow(oldTag, newTag)` that, in cloud mode, runs `update cattle set tag_id = newTag where farm_id = ... and tag_id = oldTag` (keeps the row id, so history stays attached); in IndexedDB, put the new record then delete the old one, inside one transaction. (3) After a rename, update every other animal whose `dam` or `sire` equals the old tag, and every task whose target equals it (see BUG-09). (4) Normalise tags (trim, upper case) in one helper used by every entry path.
- **Files:** `js/app.js:1597-1663`; `js/db.js:384-436` (new `renameCow`)
- **Done when:** With animals GT002 and GT005 present, renaming GT002 to GT005 shows an error and changes nothing. Renaming GT002 to GT009 keeps its history, photo and its calves' dam link (calf shows GT009 in the pedigree tab). Simulating a failing network on the rename leaves GT002 intact.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### BUG-02 "Wipe Database" and "Load Mock Data" are available to every member, one confirm, not atomic

- **What to change:** Both buttons sit in the Emergency card shown to every signed-in user (`index.html:500-507`). In cloud mode "Wipe" deletes every animal and history row in the active farm (`db.js:479-482`) after one `confirm()` (`app.js:2540`) that does not say which farm or how many animals. "Load Mock Data" (`app.js:2551-2575`) wipes the herd, deletes tasks one by one, then upserts demo cattle and overwrites paddocks; if any step fails midway the farm is left half wiped. It is also reachable while a superadmin is in another farm (BUG-18). Fix: hide the Emergency card unless `db.mode !== 'supabase'` or `db.isFarmAdmin()`; for "Wipe", require typing the farm name and show the animal count; remove "Load Mock Data" from cloud mode entirely (keep for offline demo only); make wipe also clear tasks and paddocks only if the copy says so (the card text says "browser-cached database", which is wrong in cloud mode); offer "Download backup first" inside the dialog. Do the clear and re-seed as one RPC or at least check each result before the next step.
- **Files:** `js/app.js:2538-2575`; `index.html:500-507`; `js/db.js:479-497`
- **Done when:** A user with role `member` does not see the Emergency card. As owner, Wipe does nothing until the exact farm name is typed. In cloud mode there is no way to load demo data. A forced failure on the second step of reload does not leave the herd deleted.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none (the dialog is nicer after CODE-06 but not required)

### BUG-03 Saving paddocks deletes every row first; a failed insert leaves the farm with no paddocks

- **What to change:** `savePaddocks` (`db.js:617-627`) runs `delete ... where farm_id` without checking its error, then inserts the whole list. Scenario: user adds a paddock, the insert fails (offline, unique violation, payload too big because of coordinates). All paddocks and drawn boundaries are gone from the database while the screen still shows them. Scenario 2: two people edit paddocks at once; the second save deletes the first person's new paddock. Scenario 3 (non-cloud): deleting the last paddock makes `loadAppState` show the demo paddocks again (`app.js:868`). Fix: replace with `upsert(rows, { onConflict: 'farm_id,paddock_id' })` for the changed paddocks plus a targeted `delete().in('paddock_id', removedIds)` for removals; check every `error`. Add `savePaddock(p)` and `deletePaddock(id)` and call those from the form and delete handlers instead of passing the whole list. Remove the `MOCK_PADDOCKS` fallback for anything except the explicit offline demo seed.
- **Files:** `js/db.js:600-635`; `js/app.js:857-869, 1861-1875, 2101-2106`
- **Done when:** With the Supabase insert forced to fail, the existing paddocks are still in the database after the error. Two browsers adding different paddocks both keep both. Deleting the only paddock in offline mode leaves zero paddocks after reload.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### BUG-04 Two people editing the same animal overwrite each other (lost update)

- **What to change:** `saveCow` upserts the whole row from the client's copy (`db.js:384-398`, `_appFormatToDbRow` 756-769). `currentCattleList` is only refreshed after the user's own saves (`app.js:857-858`). Scenario: Thandi opens GT002 and moves her to River Field. Meanwhile Sipho marks GT002 pregnant. Thandi's save writes the old `pregnant=false` back and Sipho's change is lost, with no error. Fix: send only the columns that changed (add `db.updateCowFields(tag, patch)`), and use the patch form for movement (pasture), event-driven pregnancy changes and task completion. For the full edit form, add optimistic concurrency: select `updated_at` when loading, `update ... where updated_at = <loaded value>`, and on zero rows returned tell the user "this animal changed, reload" instead of overwriting. Also refetch on window focus. Note `updated_at` must be maintained by a trigger (check the migration; if missing, add it, see the schema brief).
- **Files:** `js/db.js:384-398, 741-769`; `js/app.js:1103-1128, 1666-1768`
- **Done when:** In two browser windows signed in to one farm, moving a cow in window A and then ticking "pregnant" in window B (opened before A saved) keeps both changes, or B is told to reload. No silent loss.
- **Size:** L
- **Suggested model:** opus
- **Depends on:** none (easier after CODE-04)

### BUG-05 The settings-page CSV import overwrites good data with blanks and defaults

- **What to change:** `importCattle` merges `{ ...old, ...cow }` (`app.js:2854`), so every field in the incoming row wins, including defaults that the settings parser invents: empty date of birth becomes today (2724), empty pasture becomes `'house_paddock'` (2726), empty name, dam, sire become `''`, price becomes 0, pregnant becomes false. Scenario: a vet sends a spreadsheet with only Tag and Status filled in; importing it sets every listed animal's dob to today and moves it to a paddock that may not exist. Fix: the parser must return only the fields that are present in the file (leave a key out when the cell is empty), and `importCattle` must merge only keys that are defined and non-empty. New animals get defaults at creation time. Show a preview (n new, n updated, which fields change) before saving (CODE-06 provides the dialog).
- **Files:** `js/app.js:2698-2764, 2845-2858`
- **Done when:** Importing a CSV with only `Tag ID,Status` columns changes only status on existing animals and leaves dob, pasture, dam, sire, price, photo and history unchanged. A new animal with an empty dob has an empty dob, not today.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none (do together with BUG-19)

### BUG-06 History de-duplication drops genuine repeated events and double-inserts duplicates

- **What to change:** `_appendNewHistory` decides "already in the database" by `date|type|description` (`db.js:690-692, 713, 718`). (a) Two genuine entries with the same date, type and text (for example two "Tick dip" health events on one day, or two cows given the same text if you ever share a record) are collapsed: the second is skipped and never saved, but stays on screen until reload. (b) Entries within the incoming list are not compared with each other (716-727), so a double tap on Save in the event form (`app.js:1666-1700`, no disabled state) pushes two entries and inserts both. Fix: give every new history entry a client-generated UUID (`crypto.randomUUID()`) at creation and send it as the row `id` (the column is UUID), then `upsert` with `ignoreDuplicates` on `id`. Drop key-matching except for importing legacy numeric-id entries. Disable submit buttons while a save is running.
- **Files:** `js/db.js:690-739`; `js/app.js:1115-1118, 1642, 1673-1681, 1745-1751`
- **Done when:** Logging two identical events on the same day for one animal saves two rows. Double-clicking Save once saves one row. Saving the same cow twice in a row never adds rows.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### BUG-07 Save handlers have no error handling and change shared state before saving

- **What to change:** None of the `await db...` calls in the form handlers is inside try/catch (`app.js:1597-1768, 1704-1727, 1825-1888, 1522-1530, 2036-2047, 2090-2117, 2521-2548`). A failed save becomes an unhandled promise rejection: the modal stays open and nothing is said to the user. Worse, several handlers mutate the object that lives in `currentCattleList` first (`cow.history.push` at 1681, 1120, 1745; `cow.pasture = ...` at 1742; `task.status = ...` at 1106; `currentPaddockList.push` at 1871), so after a failed save the screen shows the change as done and the next successful save of that animal silently writes it. Fix: wrap each handler in try/catch with a visible error message; build a copy (`structuredClone`), save the copy, and only on success replace the object in state (or reload that one record). Never call the success message before the awaited call has resolved without error.
- **Files:** `js/app.js` ranges above
- **Done when:** With the network offline, saving a cow, event, move, task or paddock shows an error, leaves the form open, and after closing the form the herd, task and paddock lists show the old values.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### BUG-08 Errors returned by Supabase are ignored, so failures look like success

- **What to change:** supabase-js returns `{ error }` and does not throw. These places never read it: account name save shows "Account updated successfully" even when the update fails (`app.js:705-711`); `savePaddocks` delete (`db.js:620`); `switchFarm` profile update (`167-169`); `adminAccessFarm` (`803`); `_loadFarmContext` active-farm update (`133-135`); history fetch in `getAllCattle` (`349`, history silently comes back empty); `signUp` farm creation only logs (`273-274`), so the user lands on a screen saying they have no farm (see BUG-17). Fix: check and throw on every `error`, and show it. Add a small `unwrap({data,error})` helper in db.js and use it everywhere.
- **Files:** `js/app.js:701-718`; `js/db.js:133, 167, 273, 349, 620, 803`
- **Done when:** Forcing each of these calls to return an error (browser dev tools network blocking) shows an error message instead of a success message or an empty history.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### BUG-09 Deleting or renaming an animal or paddock leaves dangling references

- **What to change:** `deleteCow` (`app.js:2036-2047`, `db.js:416-436`) does not touch other animals' `dam`/`sire` or tasks whose `targetCattle` is the tag. Scenario: delete cow GT002, her calf keeps `dam = GT002`; later a new animal is registered with tag GT002 and is instantly shown as the calf's mother. Same on rename (BUG-01). Paddock delete (`app.js:2090-2117`) only blocks when Active cattle are inside (2095); Sold or Deceased animals keep a pasture id that no longer exists and show "Unknown Pasture"; tasks that mention the paddock are untouched. Fix: on cow delete, count dependants (calves, tasks) and say so in the confirm; then clear or retarget them in the same operation. On paddock delete, block if any animal at all references it, or offer "move them to ...". (Real foreign keys are in the schema brief; this task is the app side and must still work without them.)
- **Files:** `js/app.js:2036-2047, 2090-2117`; `js/db.js:416-436`
- **Done when:** Deleting a cow that has a calf asks about the calf, and afterwards the calf's pedigree tab shows "Not linked". Deleting a paddock that contains one Sold animal is refused or moves it.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** BUG-01 (shares the reference-update helper)

### BUG-10 Editing an animal silently clears dam, sire or pasture when the stored value is not in the dropdown

- **What to change:** The dam select only lists animals with gender Cow or Heifer, the sire select only Bulls (`app.js:1578-1584`), and the pasture select only current paddocks. `openCattleFormModal` assigns `select.value = cow.dam` (2410) and `cow.pasture` (2375); if the value has no option the select ends up empty, and Save writes `''`. Scenario: a calf imported with `sire = STEER-01` (gender Steer), or a dam that is not in the herd (bought-in), or a pasture that was later deleted: opening Edit and changing only the name wipes the pedigree link or location. Fix: when the stored value has no matching option, add a disabled-looking extra option with that value ("GT099 (not in herd)") so it is preserved; allow dams and sires of any gender, or at least include the current value.
- **Files:** `js/app.js:1561-1585, 2375, 2410-2411, 1638-1639`
- **Done when:** An animal with `dam = X` where X is not in the herd keeps `dam = X` after editing only its name.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### BUG-11 JSON backup leaves out paddocks and settings; restoring duplicates tasks

- **What to change:** `exportHerdToJSON` writes `farmName`, `cattle`, `tasks` only (`app.js:2642-2647`), so paddock boundaries, sizes and farm location are not in any backup. Restoring into an empty farm gives animals whose `pasture` ids have no paddock. On import, tasks are saved one by one with `db.saveTask(t)` (2672-2675); in cloud mode a task id from another farm (or a deleted task) matches no row, so it is inserted again every time the same backup is imported (`db.js:539-548`). `parsed.farmName` overwrites only the `farm_name` setting (2677-2679), not `farms.name`, so the header and the farm switcher disagree. Fix: include `paddocks`, `farm_location`, a `schemaVersion` and exportDate; restore paddocks (merge by id); de-duplicate tasks on `title + dueDate + targetCattle`; do not overwrite the farm name unless the user ticks a box; validate the file shape before touching anything and show a preview.
- **Files:** `js/app.js:2636-2657, 2662-2696`; `js/db.js:528-560`
- **Done when:** Export, wipe, import restores animals, paddocks with boundaries and tasks; importing the same file twice leaves the task count unchanged.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** BUG-03 (paddock write path)

### BUG-12 After sign-out in another tab or session expiry the login screen has dead buttons

- **What to change:** `bindAuthHandlers()` is called only when there is no session at page load (`app.js:46-50`). The `onAuthStateChange` registration (54-58) sits after that `return` and only exists on the "already signed in" path, and its `SIGNED_OUT` branch only calls `showAuthScreen()`. Scenario: user is signed in, signs out in another tab. This tab shows the login form but the Sign in, Sign up and Forgot buttons have no handlers, so only a manual reload helps. Also, a user who signs in through the form never gets the listener, so expiry is not noticed. Fix: call `bindAuthHandlers()` once at startup regardless of session state (guard with a flag), register `onAuthStateChange` once at startup, and on `SIGNED_OUT` clear `currentCattleList`, `currentTaskList`, `currentPaddockList` and close modals.
- **Files:** `js/app.js:26-68, 91-208`; `js/db.js:318-329`
- **Done when:** Sign in, open a second tab and sign out there; in the first tab the login form appears and signing in again works without reload, and no data from the previous session is visible.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none

### BUG-13 `onAuthStateChange` awaits Supabase calls inside the callback

- **What to change:** `db.onAuthStateChange` makes the callback `async` and `await`s `_loadFarmContext()` (4 Supabase queries) inside it (`db.js:318-329`). supabase-js documents that awaiting other supabase calls inside this callback can deadlock the auth lock; it also fires on every `TOKEN_REFRESHED` (about hourly) and on `INITIAL_SESSION`, re-running the farm lookup each time and resetting `farmId` from `profiles.active_farm_id`. Whether it deadlocks in practice needs confirming, but the pattern is the documented hazard. Fix: make the callback synchronous, act only on `SIGNED_IN` and `SIGNED_OUT`, and defer the work with `setTimeout(() => this._loadFarmContext(), 0)`; skip when the user id did not change.
- **Files:** `js/db.js:318-329`
- **Done when:** The callback contains no `await`; leaving the app open past a token refresh does not change the active farm or reload the farm context.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** BUG-12 (same area, do together)

### BUG-14 Double-clicking Sign in, Sign up or Finish binds every handler twice

- **What to change:** `bindViewRouting`, `bindFiltering`, `bindFormHandlers`, `bindModals` and `bindDataOperations` are called from `initializeApp` (`app.js:288-292`) and again from `finishOnboarding` (384-388), and `initFarmSwitcher` adds a `change` listener each call (567). None has a guard. On the normal path they run once, but nothing stops a second run: the login, signup and finish buttons are never disabled, so a double-click starts two `initializeApp` calls (146-161, 164-207, 465-467); a render error after binding followed by a retry also binds again. Effect: every later click runs twice (two saves, two alerts, duplicate history rows, see BUG-06). A farm switch does not rebind (it only reloads state, 567-576), so that part is fine. Fix now: add `let appBound = false` guard around the five bind calls, disable submit buttons while their request runs, and dedupe the farm select listener. The structural fix is CODE-07.
- **Files:** `js/app.js:146-161, 164-207, 282-298, 356-393, 465-467, 553-577`
- **Done when:** Double-clicking Sign in, then adding a cow, shows one "saved" message and creates one record and one history entry.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### BUG-15 Forgot-password link signs the user in but never asks for a new password

- **What to change:** `resetPasswordForEmail` redirects to `window.location.origin` (`app.js:127-129, 727-729`). Supabase then signs the user in from the link and raises `PASSWORD_RECOVERY`. Nothing in the app handles that event and there is no `auth.updateUser({ password })` call anywhere (searched). The user lands inside the app with no way to set the new password, so "reset" does not reset. Fix: handle `PASSWORD_RECOVERY` by showing a "Choose a new password" form that calls `updateUser`, with confirm field and minimum length. Also add the same form under Account settings in place of "send me a link".
- **Files:** `js/app.js:120-143, 724-739`; `js/db.js:318-329`; `index.html` (new form)
- **Done when:** Following a reset email link shows the new-password form; after saving, signing out and in with the new password works.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** BUG-12, BUG-13

### BUG-16 If the Supabase script fails to load, a cloud user is dropped into offline mode seeded with demo cattle

- **What to change:** `db.init` only enters cloud mode `if (window.supabase)` (`db.js:52`). If the CDN script is blocked (poor rural connection, ad blocker, outage), the app falls to IndexedDB, `app.js:31` skips auth entirely, and `initializeDatabaseIfEmpty` seeds the OriginalFarm demo herd into the browser (`mockData.js:263-294`). The user sees a plausible herd, adds real records to it, and none sync. The only hint is the small "Offline Browser Mode" badge. Fix: if the page is not on localhost or file and Supabase is missing, show a blocking "Cannot reach the cloud service, retry" screen instead of offline mode; never seed demo data unless the user explicitly chose "Try the demo". Self-host or pin supabase-js (CODE-01).
- **Files:** `js/db.js:35-98`; `js/app.js:26-68`; `js/mockData.js:263-295`
- **Done when:** With `cdn.jsdelivr.net` blocked, the hosted app shows a retry screen and writes nothing to IndexedDB.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none (offline behaviour proper is another brief)

### BUG-17 A transient error shows "Awaiting Farm Access"; a removed member stays pointed at the old farm

- **What to change:** `_loadFarmContext` returns silently on any profile error (`db.js:113-116`) and `getUserFarms` returns `[]` on error (158), so a network blip or expired token at start-up makes `initializeApp` show "Awaiting Farm Access" to a real farm owner (`app.js:240-266`). A failed `create_farm` RPC at signup is only logged (`db.js:273-274`), so the person who just typed a farm name is told to ask someone to add them. Separately, `removeFarmMember` (`db.js:212-219`) does not clear the removed user's `profiles.active_farm_id`; on their next login `_loadFarmContext` keeps that farm id and falls back to role `'member'` (145). The app then runs against a farm they can no longer read (needs confirming against the RLS policies: expected empty lists, and possibly the onboarding screen because settings read as empty). Fix: throw from `_loadFarmContext` and `getUserFarms` and show "Could not load your farm, Retry"; surface the `create_farm` error at signup; in `_loadFarmContext`, if there is no membership row and the user is not superadmin, discard `active_farm_id` and pick another membership (or null).
- **Files:** `js/db.js:105-160, 212-220, 270-280`; `js/app.js:213-301`
- **Done when:** With the profile request blocked, the app shows a retry message, not the awaiting-access page. A removed member signing in lands on "Awaiting Farm Access" (or their other farm), not an empty app.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** BUG-08

### BUG-18 Farm switching and superadmin "Access" leave the previous farm's screen state behind

- **What to change:** The switch handlers (`app.js:567-576`, `664-673`) only reload lists and re-render. Not reset: `selectedPaddockId` (so the paddock panel still shows the old farm's paddock, and Delete/Edit act on a paddock that does not exist, throwing at `paddock.name` on line 2102), the dashboard mini drawer, `activeTargetCowTag`, open modals, the map centre (set once from the first farm's `farm_location`, 1259-1265), drawing mode, and the farm switcher select (never updated after a superadmin access). The onboarding check is never run for a second, empty farm. `adminAccessFarm` writes the customer farm into the superadmin's own `profiles.active_farm_id` (`db.js:803`), so the next login lands in that customer's farm with no banner, with role forced to `'owner'` and the Wipe and Mock buttons live (BUG-02). Also `db.switchFarm` sets `this.farmId` before the profile update succeeds and ignores its error (165-169). Fix: one `resetViewState()` called after any farm change; recentre the map; check the update result before changing `farmId`; for superadmin access, keep the farm only in memory (do not persist) and show a visible "Support mode: viewing <farm>, Exit" bar with the Emergency card hidden.
- **Files:** `js/app.js:553-577, 664-673, 1259-1265, 2090-2117`; `js/db.js:165-178, 799-804`
- **Done when:** Select a paddock in farm A, switch to farm B: the paddock panel is closed and the map is centred on B. A superadmin who accessed a farm and reloads is back in their own farm.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** BUG-08

### BUG-19 The two CSV import paths disagree, and the parser guesses columns by position

- **What to change:** There are two importers. Onboarding uses `parseCSVImport` (`app.js:473-512`): splits on `\r?\n`, needs at least 4 columns, does not upper-case the tag, leaves dob and pasture empty. Settings uses an inline parser (2701-2743): splits on `\n`, needs at least 6 columns, upper-cases the tag, defaults dob to today and pasture to `house_paddock`, adds a history entry. The same file can create different animals depending on where it is imported ("ngu-001" versus "NGU-001" are then two animals). Parser problems that apply to both: (1) the header row is skipped and ignored, columns are read by position, so an extra or reordered column shifts every value (a "Weight" column inserted at position 5 puts a status into dob); (2) a quoted cell containing a line break is cut in two because lines are split first; (3) `""` inside quotes is dropped (the quote toggles twice and disappears: `Bessie "Big"` imports as `Bessie Big`); (4) the export writes the pasture id (`house_paddock`, `app.js:2606`) but the template file offers `House Paddock` (`app.js:408-410`), which matches no paddock id, so imported animals show "Unknown Pasture" and are counted in no paddock; (5) `Number("R12 000")` and `Number("12,000")` give NaN, then 0 (2733), and a bad sale price stays NaN (2736); (6) dates such as `15/05/2019` are accepted as is and later show age "NaN yr NaN mo" (see BUG-20); (7) the extension test is case-sensitive and other file types do nothing, with no message (2665, 2698); the file input is never cleared, so choosing the same file again does nothing (2513-2518); (8) any database error is reported as "Failed to parse CSV spreadsheet" (2757); (9) South African Excel often saves CSV with `;` as the separator (needs confirming on the owner's machine), which gives one column and "No valid cattle rows". Fix: write one RFC 4180 parser `parseCSV(text)` that handles quotes, `""`, embedded newlines, `\r\n`, a BOM, and auto-detects `,` or `;`; map columns by header name (case-insensitive, with the current English headers and the template as aliases); accept pasture by id or by name (case-insensitive) and report unknown ones; validate and normalise gender, status, dates (accept `YYYY-MM-DD` and `DD/MM/YYYY`) and numbers (strip `R`, spaces, thousands separators); return `{ rows, errors: [{line, message}] }` and show the errors. One import path for onboarding and settings. Delete the duplicate `parseCSVRow` (517 and 2870) and `db.exportCSV`.
- **Files:** `js/app.js:398-527, 2494-2518, 2662-2764, 2860-2886`; `js/db.js:773-782`
- **Done when:** The same file imported from onboarding and from settings yields identical records. A file with reordered columns, an embedded newline in Notes, a name with `""`, `;` separators and `R12 000` prices imports correctly. A row with a bad date is listed in an error report and not imported. Export followed by import gives the same animals.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** none (best done as the first pure module under CODE-03, which then adds the tests)

### BUG-20 Age calculation is wrong for some dates and breaks on bad or future dates

- **What to change:** `computeAgeMonths` builds a `Date` from the elapsed milliseconds and reads `getUTCFullYear() - 1970` and `getUTCMonth()` (`app.js:2791-2799`). That is not a calendar difference: it is off by up to a month depending on the day of the year, and leap years shift it. A date of birth in the future (typo, or the default "today" crossing midnight UTC) gives a negative difference, the date lands in 1969, `Math.abs(-1)` gives a year of 1 and the animal shows about "1 yr 11 mo". An unparseable dob (`15/05/2019`, text) gives NaN and `formatAgeString` prints "NaN yr NaN mo" (2801-2816). An empty dob returns 0, so the Calf filter (`<= 8` months, line 1158) lists every animal without a date of birth as a calf. Fix: compute whole months with year and month arithmetic (`(ny - dy) * 12 + (nm - dm)`, minus 1 if today's day is before the dob day) using local dates; return `null` for empty, invalid or future dob; show "Age unknown" or "Date of birth in the future"; make the Calf filter use `gender === 'Calf'` or a non-null age of 8 months or less.
- **Files:** `js/app.js:1157-1159, 2791-2817`
- **Done when:** Unit tests: dob 2020-01-31 on 2020-02-29 is 0 months; dob 2019-05-15 on 2026-05-14 is 6 yr 11 mo; tomorrow's date is "unknown"; empty dob is not a calf in the filter.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### BUG-21 "Today" is computed in UTC, so between midnight and 02:00 in South Africa it is yesterday

- **What to change:** `new Date().toISOString().split('T')[0]` returns the UTC date. South Africa is UTC+2, so from 00:00 to 02:00 local time the date is one day behind. It is used for history dates (`app.js:1115, 1642, 1747`), the default event date, task due date and dob (`2422, 2434, 2465`), the CSV note (2724, 2740) and the export file name (2625, 2651). Early morning calving checks are exactly when this happens. Also a new animal's dob defaults to today (2422), so skipping the field registers a newborn calf; leave it empty and require it. Fix: one helper `todayLocal()` using `getFullYear/getMonth/getDate` (or `Intl` with `Africa/Johannesburg`); replace all nine uses.
- **Files:** `js/app.js:1115, 1642, 1747, 2422, 2434, 2465, 2625, 2651, 2724, 2740`
- **Done when:** With the system clock set to 2026-12-06 01:00 SAST, a new event defaults to 2026-12-06, not 2026-12-05. A new cow form has an empty dob.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### BUG-22 Paddock form: a bad boundary wipes the old one, ids are fragile, names are not unique on edit

- **What to change:** (1) If the coordinates field holds text that is not valid JSON, the parse error is only logged and `coords` becomes `null`, so Save removes the saved boundary (`app.js:1835-1843, 1858`). (2) The id is made from the name by lower-casing and replacing non-alphanumerics with `_` (1852). A name with no ASCII letters or digits gives id `''`; the edit form then treats `''` as "new paddock" (1861), so it can never be edited and a second such name is refused (1867). (3) Uniqueness is only checked for new paddocks (1866), so renaming "River Field" to "House Paddock" creates two paddocks with the same name in every dropdown. (4) If the id is not found on edit, nothing changes but "saved successfully" still shows (1863-1887). (5) `data-id="${paddock.id}"` is used unescaped inside a CSS selector (1337, 1884). (6) The size is free text (`12`, `12.5ha`, `12,5`) and only plain numbers get "ha" added (1847), so sizes cannot be summed or compared. Fix: validate the JSON and refuse to save on error; generate ids as `slug + '-' + short random` (or `crypto.randomUUID()`), never from the name; check name uniqueness (case-insensitive) on add and edit; store size as a number of hectares; use `CSS.escape`.
- **Files:** `js/app.js:1825-1888, 1337, 1884, 2894-2930`
- **Done when:** Editing a paddock with a corrupted coordinates field refuses to save; two paddocks cannot share a name; a paddock named with only accented or symbol characters can be created and edited later.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** BUG-03

### BUG-23 Editing a completed task re-opens it and loses its priority

- **What to change:** `openTaskFormModal` maps `Completed` to `Pending` when loading the form (`app.js:2461`), so editing only the title of a completed task makes it pending again. The task submit handler never sends `priority` (1708-1715), and `saveTask` fills in `'medium'` (`db.js:535`), so editing resets priority. Toggling a task back from Completed always sets `Pending`, losing `Urgent` (1106). Free-text target (`task-cattle-field`, 1713) is not upper-cased or checked against the herd, so a task for "gt002" never logs to the animal on completion (1110-1112). Dashboard "upcoming tasks" sort uses a comparator that is not consistent (`1038`) and ignores due date, so the four shown are not the soonest. Fix: keep the real status in the form (add Completed to the select), carry `priority` through, restore the previous status on un-complete, make the target a select of tags plus "All Active", and sort by due date with overdue first.
- **Files:** `js/app.js:1036-1040, 1103-1128, 1704-1727, 2443-2471`; `js/db.js:528-560`
- **Done when:** Editing the title of a completed task leaves it completed; an Urgent task ticked and unticked is Urgent again; a task targeting a typed lower-case tag is rejected or normalised.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### BUG-24 Large herds: reads may be silently truncated (needs confirming)

- **What to change:** `getAllCattle` loads history with `.in('cattle_id', allIds)` (`db.js:342-351`) and ignores a failure (`if (!hErr)`). Two limits apply, both needing confirming against the project settings: Supabase returns at most 1,000 rows per request by default, and a long `.in()` list makes a very long URL (36 characters per id). With a few hundred animals and years of events, history can come back truncated or the request can be rejected, and the UI then shows animals with missing history without any error. `_appendNewHistory` has the same pattern at 704-711, so a truncated "existing" list leads to duplicate inserts on re-import. Fix: page with `.range()` in loops of 1,000 for cattle and history, query history by `farm_id` (the column exists) instead of listing ids, throw on error. Better, load history lazily when the animal's details open (CODE-09).
- **Files:** `js/db.js:333-351, 698-739`
- **Done when:** A test farm with 1,200 history rows returns all of them; a failed history request raises an error instead of an empty list.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none

### BUG-25 The in-app manual renderer breaks code blocks and fetches a developer README

- **What to change:** `loadAndRenderReadme` fetches `/README.md` from the site root (`app.js:3137`), which is the developer README (server and PowerShell instructions) shown to farmers, and on hosts that rewrite unknown paths to `index.html` it would render the page's HTML as markdown (`response.ok` is true; needs confirming for the live host). `parseMarkdownToHTML` (3178-3244): fenced code is turned into `<pre><code>` and then the later steps run over it, so `# comment` lines inside a bash block become `<h1>`, `- x` becomes list items and `**x**` becomes bold; the final paragraph pass wraps every line after the first inside `<pre>` in its own `<p>` and drops blank lines, so multi-line code blocks are mangled. The "unescape `<i class=...>`" rule (3187) re-opens HTML with `$1` pasted into an attribute, so a README line like `<i class=x onmouseover=...>` becomes live markup (only the repo owner controls the file, so low risk, but it defeats the escaping). No links, numbered lists or tables. Fix: stop hand-parsing; bundle a dedicated `docs/manual.md` as a build asset (`import manual from './manual.md?raw'`) and render with `marked` plus `DOMPurify`. Keep the static fallback text only for file:// mode.
- **Files:** `js/app.js:3125-3244`
- **Done when:** The manual page shows multi-line code blocks intact, no `<h1>` inside code, and no network fetch of `/README.md`.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** CODE-01 (needs npm). User documentation content itself belongs to another brief.

### BUG-26 Smaller defects (fix in one pass)

- **What to change:** Each is verified by reading unless marked.
  1. Implicit global `paddockCows = paddockCattle` without declaration (`app.js:1369`), which throws if the code ever runs as a module or in strict mode.
  2. `renderPasturesView` is `async` and is called without `await` in many places (`295-298, 572, 1660`); it checks `!farmMap` and then awaits `getSetting` before `L.map` (1257-1263). Two overlapping calls both reach `L.map('farm-gis-map')`, which throws "Map container is already initialized". Create the map synchronously, centre it afterwards.
  3. Sign-out `<li>` is given the `nav-item` class (539-541) and `bindViewRouting` runs after it exists, so clicking Sign Out also hides every view (`target` is undefined) while the sign-out request runs.
  4. `compressImage` draws onto a canvas and exports JPEG (`db.js:833-854`): transparent PNGs get a black background. There is no file type or size check, and `reject(err)` passes an Event. Fill white first, check `file.type` starts with `image/` and size under 15 MB.
  5. CSV export has no UTF-8 BOM, so Excel shows names with accents wrongly (`app.js:2623`), and cells starting with `=`, `+`, `-` or `@` are not neutralised (spreadsheet formula injection; `escapeCSV`, 2860-2868). Prefix such cells with `'`.
  6. Pregnancy detection uses substring matching (`1685-1691`): "Not confirmed pregnant" sets `pregnant = true`. Use a proper choice (Confirmed pregnant, Open, Calved) in the event form instead of text matching.
  7. `getUserFarms` dereferences `m.farms.id` (`db.js:159`); if a membership row comes back with `farms = null` the whole start-up throws (needs confirming; depends on policies).
  8. `url('${cow.image}')` is built by string concatenation (`app.js:2379`); an image value from an imported JSON containing `')` breaks out of the CSS value. Set the style through `style.backgroundImage = 'url(' + JSON.stringify(...) + ')'`, or use an `<img>`.
  9. `JSON.parse` import and CSV import do not validate; a cow without `breed` or `status` makes `renderCattleHerd` throw (`cow.breed.toLowerCase()` at 1150, `cow.status.toLowerCase()` at 1193), blanking the herd view. Run every incoming cow through one `normaliseCow()` (also in `getAllCattle`).
  10. Onboarding saves the default map position (central Eastern Cape) as the farm location even if the user never clicked the map (`app.js:365`). Save only after a click. Any member of an empty farm also sees onboarding and can overwrite the farm name and location (`269`); show it to admins only.
  11. Pedigree selects allow an animal to be its own dam or sire (the select includes itself when editing, 1578-1584).
  12. `db.js` and `app.js` both embed the Supabase URL and key (`app.js:34-37`, `db.js:12-13`); the key is a publishable key, but keep it in one config module.
  13. `getSetting` in server mode turns false and 0 into null (`db.js:672`).
- **Files:** as listed
- **Done when:** Each numbered item has a one-line check in the pull request description (for example: item 3, clicking Sign Out does not flash a blank page; item 9, importing a JSON cow without `breed` still renders the herd).
- **Size:** M
- **Suggested model:** haiku
- **Depends on:** none

### CODE-01 Add Vite, Vitest, ESLint and Prettier without changing behaviour

- **What to change:** Add `package.json` scripts (`dev`, `build`, `preview`, `test`, `lint`) using Vite. Keep `index.html` at the root and keep the three existing `<script src>` tags working at first (Vite serves them as is). Install `@supabase/supabase-js` and `leaflet` from npm at pinned versions and import them in a small `src/config.js` / `src/supabaseClient.js`; read the URL and key from `import.meta.env.VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (with a committed `.env.example`), and use them in both places where they are duplicated today. Remove the jsDelivr and unpkg `<script>` tags. Add a `.github/workflows/ci.yml` that runs lint, test and build. Keep `server.js` and `npm run start` unchanged (local-server removal is another brief).
- **Files:** `package.json`, `index.html:11-15, 1055-1057`, new `vite.config.js`, `.env.example`, `.eslintrc`/`eslint.config.js`, `.github/workflows/ci.yml`, `js/db.js:12-13`, `js/app.js:34-37`
- **Done when:** `npm run dev` serves the app and signing in works; `npm run build` produces `dist/` that works when served statically; searching the repo for the Supabase URL finds it only in `.env.example`; CI is green.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### CODE-02 Turn app.js and db.js into one ES module entry

- **What to change:** Create `src/main.js` and load it with `<script type="module">`. Convert `js/db.js` to `export class CattleiticsDB` plus `export function compressImage`; convert `js/mockData.js` to named exports. In `main.js` import them, create `db`, and keep the rest of `app.js` content temporarily in `src/legacy-app.js` with the same function bodies. Because inline `onclick` handlers (`app.js:259, 610, 637, 824, 1002, 1317, 1371`; `index.html:279, 300`) look up globals, assign the few functions they call onto `window` (`openCattleDetailsModal`, `adminAccessFarm`, `removeFarmMember`) as a temporary bridge, with a `// TEMP: removed in CODE-07` comment. Module scope is strict, so BUG-26 item 1 (the implicit global) must be fixed first or in this step.
- **Files:** `index.html:1055-1057`, `js/*` moved to `src/`, new `src/main.js`
- **Done when:** The app behaves the same as before (login, add cow, move cow, import CSV, draw paddock) with a single `<script type="module">` and no top-level `let` globals leaking to `window` except the listed bridge functions.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-01, BUG-26

### CODE-03 Extract pure logic into tested modules

- **What to change:** Move these into `src/lib/` as pure functions with no DOM or `db` access, and add Vitest files next to them: `csv.js` (`parseCSV`, `toCSV`, `escapeCSV`, header mapping from BUG-19), `age.js` (`ageInMonths`, `formatAge`, from BUG-20), `dates.js` (`todayLocal`, from BUG-21), `importMerge.js` (`mergeImport(existing, incoming)` returning `{ merged, added, updated, errors }`, the pure core of `importCattle`, `app.js:2845-2858`), `geo.js` (`polygonAreaHectares`, `app.js:3087-3119`), `escape.js` (`esc`), `paddockId.js`, `normalise.js` (`normaliseCow`, `normaliseTask`). `app.js` then imports them. Required test cases: CSV with quoted comma, `""`, embedded newline, `\r\n`, BOM, `;` separator, reordered and missing columns; age on month ends, leap day, future and invalid dob; merge keeps photo and history and never blanks a field with an empty cell; area of a 100 m by 100 m square at latitude -33 is within 1% of 1 ha, and a triangle and a clockwise versus anticlockwise polygon give the same area.
- **Files:** new `src/lib/*.js`, `src/lib/*.test.js`; `app.js:473-527, 2791-2817, 2845-2886, 3087-3119`
- **Done when:** `npm test` runs at least 40 assertions covering the cases above and passes; `app.js` no longer defines `parseCSVRow`, `computeAgeMonths`, `escapeCSV` or `calculatePolygonAreaHectares` itself.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-02, BUG-19, BUG-20, BUG-21 (implement the fixed versions here if those are not yet done)

### CODE-04 Split db.js into a storage interface, adapters and services with an injected client

- **What to change:** Replace the three-mode class with: `src/data/types.js` (JSDoc typedefs `Cow`, `HistoryEntry`, `Task`, `Paddock`), `src/data/supabaseStore.js` (cattle, history, tasks, paddocks, settings, taking `client` in its constructor instead of reading `window.supabase`), `src/data/indexedDbStore.js` (offline demo only), `src/data/farmService.js` (farm context, switch, members, admin), `src/data/authService.js` (sign in, sign up, reset, `onAuthStateChange` with the BUG-13 fix), and `src/data/index.js` that picks the store once at start-up. All stores implement the same methods (`listCattle`, `saveCow`, `patchCow`, `renameCow`, `deleteCow`, `importCattle`, `savePaddock`, `deletePaddock`, ...), return normalised objects, and throw on error (`unwrap`). Remove dead code (`exportCSV`). Keep a compatibility `db` object exposing the old method names so `app.js` keeps working during the move. Server mode stays in an adapter until its removal brief runs.
- **Files:** `js/db.js` (whole file) into `src/data/*`
- **Done when:** The app works as before; `grep -r "window.supabase" src` finds nothing; each store file is under 300 lines; no Supabase call in `src/data` ignores `error`.
- **Size:** L
- **Suggested model:** opus
- **Depends on:** CODE-02, BUG-01, BUG-03, BUG-04, BUG-06, BUG-08, BUG-13 (so the fixes are carried over once, not twice)

### CODE-05 Test the Supabase store against a fake client

- **What to change:** Write `src/test/fakeSupabase.js`: an in-memory object with `from(table)` returning a chainable builder that supports `select`, `insert`, `update`, `upsert` (with `onConflict` and `ignoreDuplicates`), `delete`, `eq`, `in`, `order`, `limit`, `range`, `single`, `then`, backed by arrays, with switches to inject `{ error }` or latency for a given table and call number, plus `rpc` and `auth` stubs. Using it with Vitest, test: `saveCow` twice does not duplicate history; two identical same-day events both persist; `renameCow` keeps history and refuses an existing tag; `savePaddock` failure leaves other paddocks intact; `bulkSaveCattle` chunks of 50 and a failure in chunk 2 reports which animals were saved; `getAllCattle` pages past 1,000 history rows; `_loadFarmContext` throws on profile error; a removed member falls back correctly; `onAuthStateChange` callback does no awaits.
- **Files:** new `src/test/fakeSupabase.js`, `src/data/*.test.js`
- **Done when:** `npm test` includes at least 15 store tests that pass, and breaking one of the fixed behaviours on purpose (for example re-adding delete-all in `savePaddocks`) makes a test fail.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-04

### CODE-06 Replace alert() and confirm() with non-blocking toast and dialog components
> Tracked as **UX-02** in brief 06 (same work). Read both descriptions, do it once; this entry is not in the tracker.

- **What to change:** Add `src/ui/toast.js` (`toast.success/error/info(message)`, auto-dismiss, `aria-live="polite"`) and `src/ui/dialog.js` (`await confirmDialog({ title, message, confirmLabel, danger, requireText })` returning a boolean, built on the existing `.modal-overlay` styles, focus trapped, Escape cancels). Replace all 34 `alert()` and `confirm()` calls in `app.js` one view at a time. Destructive actions use `danger` with `requireText` set to the farm name or tag for wipe and cow delete. Errors from BUG-07 go through `toast.error`. The dialog must also support a body of HTML-escaped lines for the import preview (BUG-05).
- **Files:** `js/app.js` (34 call sites, found by `grep -n "alert(\|confirm("`); new `src/ui/*`; `css/styles.css` (toast styles)
- **Done when:** `grep -rn "alert(\|confirm(" src` returns nothing; deleting a cow, wiping and removing a member all use the dialog; the page never blocks on a native dialog.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-02

### CODE-07 Remove inline onclick handlers and use delegated, one-time listeners

- **What to change:** Replace every inline `onclick` (seven in generated HTML in `app.js`, two in `index.html`) with `data-action="..."` plus `data-*` values, and one delegated listener per container (`document.addEventListener('click', e => { const el = e.target.closest('[data-action]'); ... })`) that looks up an `actions` map. Remove the temporary `window` bridge from CODE-02. Put all binding behind a single `bootstrap()` function that runs once (guard flag) and registers listeners with an `AbortController` signal, so signing out can call `controller.abort()` and signing in can bind again cleanly; `finishOnboarding` and `initializeApp` stop calling the bind functions. Add a lint rule banning `onclick=` strings.
- **Files:** `js/app.js:259, 610, 637, 824, 1002, 1317, 1371`; `index.html:279, 300`; `js/app.js:213-301, 356-393`
- **Done when:** `grep -rn "onclick=" index.html src` returns nothing; nothing is assigned to `window`; double-clicking Sign in cannot create two sets of listeners (BUG-14 stays fixed without its guard flag).
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-02, BUG-14

### CODE-08 Split the app by feature into modules

- **What to change:** Move code out of `legacy-app.js` into `src/features/`, one folder per area, each exporting `mount(container, ctx)`, `render(state)` and `unmount()`: `auth/` (login, signup, reset, awaiting-access), `onboarding/`, `dashboard/`, `herd/` (cards, filters, details modal, pedigree, cow form), `pastures/` (map, polygon drawing, paddock form), `tasks/`, `settings/` (import/export, account, team, farm name), `admin/`, `manual/`. Use the line ranges in "Current state" as the cut lines. Shared helpers go to `src/lib/` and `src/ui/`. `src/main.js` keeps only bootstrap and routing (hash routing so back/forward and bookmarks work). Move one feature per commit, run the app after each.
- **Files:** `js/app.js` (all), new `src/features/*`
- **Done when:** No file under `src/` is over 400 lines; `legacy-app.js` is deleted; every nav item still works; the app starts without console errors.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** CODE-03, CODE-06, CODE-07

### CODE-09 One state store and render pattern instead of "reload everything then re-render everything"

- **What to change:** Add `src/state/store.js`: a small store holding `{ user, farm, cattle, tasks, paddocks, settings, ui: { selectedPaddockId, activeCowTag, filters } }` with `getState()`, `subscribe(selector, fn)` and `dispatch(action)`. Actions (`saveCow`, `moveCow`, `logEvent`, `toggleTask`, `savePaddock`, `switchFarm`, ...) call the data layer, then update only the affected record in state (replace the one cow, not a refetch), and roll back on error (this is the structural fix for BUG-07). Each feature's `render(state)` subscribes to just the slices it shows, and renders through one small helper (`html` template that escapes by default, or `lit-html`) so `esc()` cannot be forgotten. Farm switch and sign-out become `store.reset()` (the structural fix for BUG-18). Load history per animal on demand and keep photos out of the list query (the Storage move itself is another brief). Pastures keep one persistent Leaflet layer group that is updated, not rebuilt. Replace `loadAppState()` and its 2 to 5 follow-up render calls everywhere; the function must no longer exist.
- **Files:** new `src/state/*`; all `src/features/*`
- **Done when:** `grep -rn "loadAppState" src` returns nothing; saving one cow makes one network write and zero full refetches (check in the browser network tab); switching farm leaves no data from the previous farm on screen; polygons are not recreated when only a task changes.
- **Size:** L
- **Suggested model:** opus
- **Depends on:** CODE-08

### CODE-10 Type checking with JSDoc first, TypeScript only if wanted

- **What to change:** Add `tsconfig.json` with `allowJs`, `checkJs`, `strict` off at first, and fix the errors the checker reports in `src/data` and `src/lib` (use the typedefs from CODE-04). Turn strictness on per folder as each is clean. Make `npm run typecheck` part of CI. Converting files to `.ts` is optional later and mechanical because the types already exist; do not do it in the same change.
- **Files:** `tsconfig.json`, `src/**/*.js`, `.github/workflows/ci.yml`
- **Done when:** `npm run typecheck` passes with `strict: true` for `src/lib` and `src/data`; CI runs it.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-04 (and CODE-09 for the full tree)

### CODE-11 Browser-level smoke test of the main flows (optional but recommended)

- **What to change:** Add Playwright with one spec using a mocked Supabase network (route the REST calls to the fake data from CODE-05 or to a local Supabase) covering sign in, add cow, move cow, log event, import CSV, wipe with typed confirmation. Run it in CI on pull requests.
- **Files:** new `e2e/`, `playwright.config.js`, `.github/workflows/ci.yml`
- **Done when:** `npm run e2e` passes locally and in CI, and fails if a handler is bound twice (assert that one save creates one history row).
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE-08

## Out of scope

- Offline use and installability (service worker, sync queue): another brief.
- Moving photos to Supabase Storage and thumbnails: another brief (this brief only records that base64 photos are downloaded with every list load).
- Real foreign keys, `date` columns, `updated_at` triggers and unique constraints in the schema: another brief. BUG-04 and BUG-09 need an `updated_at` trigger and benefit from foreign keys, but the app-side fix must not wait for them.
- New farm features (weights, breeding calendar, reports, stocking rate).
- UI design, responsive layout and accessibility fixes (focus management inside the new dialog in CODE-06 is in scope, the rest is not).
- Writing the farmer-facing user documentation (BUG-25 only fixes how it is displayed).
- Removing local-server mode and `server.js`.
- Row Level Security and policy review (already done on this branch).
- Converting every file to `.ts` (CODE-10 only prepares for it).

## How to verify the whole brief

1. `npm ci && npm run lint && npm run typecheck && npm test && npm run build` all pass, and CI shows the same.
2. `grep -rn "alert(\|confirm(\|onclick=\|loadAppState\|window.supabase\|toISOString().split" src index.html` returns nothing.
3. Scripted data-safety checks on a scratch farm (a Supabase test project, never a real farm):
   - Rename a tag onto an existing tag: refused. Rename to a new tag: history, photo and calf links kept.
   - Add a paddock with the network blocked: error shown, existing paddocks still present after reload.
   - Two browsers: move a cow in one, mark pregnant in the other: both changes survive or the second is told to reload.
   - Import a CSV with only `Tag ID,Status`: nothing else changes. Import a CSV with reordered columns, `;` separators, an embedded newline and `R12 000`: all rows correct and the error report lists bad rows.
   - Export JSON, wipe (typed farm name required, member role cannot see the button), import JSON: animals, paddocks with boundaries and tasks are back; a second import adds nothing.
   - Log the same event twice on one day: two rows. Double-click Save: one row.
4. Auth: sign out in a second tab and confirm the first tab shows a working login; follow a password-reset email and set a new password; block the CDN or Supabase and confirm a retry screen, not demo data.
5. Dates and ages: set the clock to 01:00 SAST and confirm "today" is the local date; a dob of tomorrow shows "unknown"; an empty dob is not listed under Calf.
6. With a test farm of 1,200 history rows, the herd loads completely and one cow save causes one write and no full refetch in the network tab.
7. Every task above has its "Done when" ticked in the pull request, and every "needs confirming" item (BUG-13, BUG-17, BUG-19 item 9, BUG-24, BUG-25, BUG-26 items 7) has a short note saying what was found.
