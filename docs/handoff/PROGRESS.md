# Progress record

Last updated: 10 December 2026, second autonomous session.

Read this first when picking the project up again. The per-task status is in the tracker (`docs/handoff/tracker/status.json`, published at https://claude.ai/artifact/LNe7i9k6bXAJigzGvc629G).

## Where things stand

- `main` is pushed and is what https://cattle.seagers.co.za serves. CI passes. No open branches or pull requests.
- The live Supabase database (project ref `pgerylvrwlyhviptwtym`) has three migrations applied, all in `supabase/migrations/` with CLI names and recorded in the live migration history.
- The Supabase CLI is installed in the repo (`npx supabase`), logged in and linked. A schema dump (`db dump`) needs Docker, which is not installed.

## Done and deployed

- **Release:** security and data-loss fixes merged (PR 1).
- **Database:** superadmin self-promotion blocked, members view obeys row rules, email lookup restricted, farm creation through `create_farm()` only, function search paths pinned, anonymous access to helper functions closed, indexes added, and a guard so only an owner can add, change or remove owners and admins and a farm always keeps one owner. Each was tested in a rolled-back transaction as owner, admin, member and outsider.
- **Repo:** real farm data and photos replaced with a fictional demo farm, licence, CI, SECURITY and CONTRIBUTING, true README, hardened local server, security headers with a content security policy, pinned libraries with integrity hashes, keep-alive job (Mondays and Thursdays).
- **Bugs:** BUG-01 to BUG-26 (BUG-15 password reset needs a real email to test; BUG-26 item 6 is partial).
- **UI:** bottom tab bar, phone layouts, touch targets, form input types, contrast, wording, breed lists, toasts and inline errors in place of pop-ups, a confirm dialog, accessible modals, saving and offline feedback, map controls on a phone, undo for deletes and task completion, empty states, safer settings, a short in-app guide.
- **Docs:** `docs/user/` holds the style guide, index, quick start, 15 how-to pages, CSV guide, backups, troubleshooting, FAQ, glossary, and drafts of the privacy notice, terms, four "making it useful" guides and a one-pager.

## What has NOT been tested

- **Nothing has been tested while signed in to the cloud app.** All browser testing was in local-server mode on a phone-sized screen, plus loading the sign-in screen in cloud mode. Database rules were tested by simulation only. The first thing to do next is sign in on the live site and walk through the quick start (`docs/user/quick-start.md`).
- Offline (IndexedDB) mode, real phones, screen readers, password reset by email, two people editing at once, herds over 1000 animals.
- The user docs were written from the code, not from a click-through, and have no screenshots yet.

## Added on 10 December 2026 (all deployed)

- **New-user blockers fixed:** a paddock is optional when adding cattle (animals without one show on an "Unassigned" card); if email confirmation is on, the farm is created at first sign-in instead of leaving the user on "Awaiting Farm Access".
- **Smaller fixes:** CSV export writes paddock names and import accepts names; "Download CSV template" in Settings; 8-character passwords everywhere; first history entry is "General" unless something was bought; remove a photo; delete a history event; completing a task can record it on the animals' history; duplicate tags in a CSV are reported; deleting an animal asks first; farm location can be changed in Settings.
- **Help site:** live at https://cattle.seagers.co.za/help/ , generated from `docs/user/` by `npm run build:help` into `help/` (committed). CI fails if `help/` is stale. The in-app guide links to it.
- **Installable and readable offline:** libraries and fonts are served from `vendor/`, a manifest and icons, a service worker (`sw.js`, network-first for the app's own files), an "Install on your phone" card in Settings, and a read-only view of the last loaded records when there is no signal. Saving changes offline is NOT built: it waits until someone can test while signed in.
- **Live check:** `.github/workflows/live-check.yml` runs after every push and checks that the files the app needs are served and private files are not. Added after a deploy on 10 December hid `vendor/supabase` for about three minutes because of an unanchored rule in `.vercelignore`.

- **Website page (WEB-01):** the Cattleitics page on seagers.co.za was rewritten, committed locally in the personal-website repo and deployed on 10 December 2026 (that commit is not pushed to its remote).

- **Usage statistics (10 December 2026):** the Admin Panel has a "Usage" card (totals, a farms table, an accounts table with email and last sign-in, CSV download). It reads `admin_usage_stats()`, a database function that refuses anyone who is not a super admin (migration `20261210100000_admin_usage_stats.sql`, applied). Checked live as the owner. Support mode ("Access" on a farm) is still untested on a farm the super admin is not a member of.

- **Address (10 December 2026):** the app now lives at https://cattle.seagers.co.za (a CNAME at 1-grid pointing to Vercel). The old cattleitics.vercel.app address still works. Supabase Authentication URL settings must list the new address (owner task).

- **Git history restarted (10 December 2026):** the repository now has one starting commit; the earlier 110 commits, which held a real farm's records and photos, were removed from `main` and the old branch was deleted. A scan of every old commit found no credentials (only the public Supabase key). A private backup of the old history is kept outside the repository by the owner. GitHub still keeps the old commits reachable by commit ID through pull request 1 until the repository is deleted and recreated, or GitHub Support purges them. Old Vercel deployments are behind Vercel sign-in.

- **UX-18 finished (10 December 2026):** no inline event handlers or inline display styles remain; show and hide uses the `.is-hidden` class. The two inline scripts moved to `js/form-helpers.js` and `js/breeds.js`, and `script-src` in `vercel.json` no longer has `unsafe-inline`. Checked locally under the strict policy and signed in on the live site.

- **Real phone test (10 December 2026):** Samsung SM-G990E, Android 16, Chrome, over USB debugging, signed in as the owner. Dashboard, Herd, Map and the More sheet display correctly at 360 px wide. With flight mode on and Wi-Fi off, the app reloads from the phone, shows the offline banner with the time of the saved copy, the 55 animals with photos, and the map with cached tiles; when the connection returns it goes back online by itself. Two phone-only bugs found and fixed: the Map view widened the page and pushed the bottom tab bar off the screen (`html { overflow-x: hidden }`), and the offline banner covered the page title (the page now leaves room for the measured banner height). Later the same day: installed from the **Install Cattleitics** button in Settings (Chrome made a WebAPK), opened the installed copy (own window, already signed in, 55 animals), then with real taps and the phone keyboard added an animal, edited its name, logged a history event and deleted it; the database was left clean. Not tested on the phone: the installed copy with no signal, taking a photo, an iPhone.

- **Phone Back button (10 December 2026):** Back now closes the top pop-up (cow profile, forms, confirm dialogs) instead of leaving the app. While any pop-up is open the app holds one extra browser-history step (`modalHistoryHold` / `modalHistoryRelease` and a `popstate` listener in `js/app.js`). Tested in a desktop browser with `history.back()`: single, nested, unsaved-form ("Discard changes?") and quick close-and-reopen cases pass. Not yet tested with the real Back button on a phone (the phone had been unplugged). Back on a main screen with nothing open still leaves the app.

- **FEAT-02 bulk actions and FEAT-09 deaths and losses (10 December 2026):** The Herd screen has a paddock filter, an animal count and **Select several**; a fixed bar then offers **Move** and **Log event** for the ticked animals (`saveForSeveral`, `finishBulk`, `applyEventToCow` in `js/app.js`). Saves run one animal at a time through `db.saveCow`, so a failure part-way leaves the earlier ones saved and the failed tags ticked; a single database call would be better once DATA-05 is done. Bulk change of status was added the same evening: **Status** in the bar opens `bulk-status-modal` (sold with date, one price for each and buyer; deceased or missing with date and cause; back to active), tested on the local copy. Status gained **Missing**; changing to Deceased or Missing asks for date, cause and a note and writes a history entry (`updateStatusFields`, `statusChangeEntry`); selling and coming back to Active also write one. No database change was needed. Tested on the local copy at desktop and phone width: bulk move (skips animals already there), bulk event, select all with the paddock filter, died, missing reasons, head count drop, pedigree kept, back to Active. Not tested signed in on the live site with real saves, or on the real phone.

- **FEAT-08 reports and printouts (10 December 2026):** New **Reports** screen (in **More** on phones) and new file `js/reports.js`, which only reads `currentCattleList`. Five reports: herd register, calving summary, sales and purchases, deaths and losses, animal record (also reached from **Print Record** on the profile). The report is drawn as a white sheet and `@media print` in `css/styles.css` prints only that sheet. Deaths and losses reads the history entries written by FEAT-09 (text starting `Died.` or `Went missing.`), so changing that wording breaks the report. Calving counts animals by date of birth and leaves out bought-in animals. `.main-content { min-width: 0 }` was added so wide tables cannot widen the page on a phone. Tested on the local copy: all five reports, print rules applied to the screen, phone width. Not tested: a real print or PDF from a browser's print window, a real phone, the live site signed in.

- **CODE-11 browser smoke test (10 December 2026):** `npm run test:smoke` runs Playwright (`playwright.config.js`, `tests/smoke.spec.js`) against the local server on a throwaway copy of the sample data (`tests/start-server.js`, `DATA_DIR` in `server.js`), and CI runs it on every push. Six tests: dashboard loads; add, duplicate tag refused, move, log event, Back closes the profile, record a death, reports, delete; group move and group event; map, tasks and settings open and Back steps between screens; Cancel asks before discarding; phone width (every screen is 360 px wide and the tab bar stays on screen). It covers local mode only: nothing signed in, no Supabase, no offline snapshot.
- **Housekeeping (10 December 2026):** Back on a main screen now returns to the previous screen (one history step per change of screen, `viewFromHistory`). Cancel and the X on the cattle, event, task, move and paddock forms ask "Discard changes?" when something was typed. On wide screens the paddock list cards were squeezed and each head count landed on the card below; fixed with `flex-shrink: 0`.

- **DOC-02 screenshots (10 December 2026):** `npm run screenshots` (`scripts/screenshots.js`) drives the local server at phone size on a throwaway copy of the sample data and writes `docs/user/images/*.jpg`; `scripts/build-help.js` copies them into `help/images/` and fails on a missing image or missing alt text. 23 of 26 placeholders have pictures; the Create Account form, the first-run setup screen and Invite a Member only exist signed in and still need pictures. The run found that on phones the profile's tabs (history, pedigree, vet log) were squeezed into a 32 px strip; fixed, with a smoke test for it. Noted, not fixed: the map pop-up covers the My location and Full screen buttons on a phone, paddock labels overlap when paddocks are small, a few labels in the cattle form sit beside their field instead of above, and the report table gives no hint that it slides sideways.

- **FEAT-03, 04, 05, 06 (10 December 2026): weights, calving, treatments, grazing.** One data change underneath: `cattle_history.details jsonb` (migration `20261210150000`) holds structured facts next to the readable text, and `paddocks.rest_days` holds a rest target. In the app a history entry may carry `details`: `{ weightKg }`, `{ product, dose, withdrawalDays }`, `{ calving: { result, ease, calfTag, calfSex } }`, `{ from, to }` for moves. The sums are in `js/records.js` (no page dependencies, unit-tested), the screen parts in `js/events.js`.
  - Weights: event category Weight, a per-animal list under Select several > Weigh, a Weight and growth card with a chart on the profile, report "Weights and growth".
  - Treatments: optional medicine, dose and withdrawal days on a Health event; an amber strip on the herd card, a notice on the profile and a warning (not a block) when selling; report "Treatments and withdrawal". Meat withdrawal only, days typed from the label.
  - Calving: Pregnancy result Calved shows calf fields; with a tag the calf is saved as a new animal (dam, sire guessed from the service record, same breed and paddock, birth weight as first weighing). The cow is saved first, then the calf, as two writes: if the second fails the cow's history already names the calf and the calf must be added by hand.
  - Grazing: worked out from Move entries (`details.from/to`, or the paddock names in old entries' text). A paddock whose animals have no recorded arrival shows "Being grazed" with no count. Changing the paddock on the animal's form now also records a move. Report "Grazing and rest".
  - Tests: `tests/weights-and-more.spec.js` (7 tests). Tested in local mode only; the owner then tried a weight and a treatment on the live herd, signed in, on 10 December 2026 and reported that it works (calving and rest targets not confirmed signed in).
  - Design: the report sheet restyled as a stock-book page (farm name masthead, double rule, lined-up figures, side shadow when a table scrolls); sale and calving-date labels in the cattle form now sit above their fields.

- **Map on phones (10 December 2026):** while a paddock pop-up is open the My location and Full screen buttons are hidden (`.map-toolbar.is-behind-popup`); paddock name labels no longer overlap (`updatePaddockLabels`: bigger paddocks keep their label, a clashing one is hidden until you zoom in); the tile credit stays on one line.

- **Dashboard "Needs attention" (11 December 2026):** the in-app half of FEAT-07. `attentionItems()` in `js/records.js` lists late tasks and tasks due within 7 days, cows due to calve within 21 days (or up to 60 days overdue), animals under withdrawal, and paddocks rested past their target; `renderAttention()` draws it above the dashboard panels and hides it when empty. Reminders by email or push are not built (they need a sender and the owner's decision).
- **Calving save (11 December 2026):** the calf save is tried twice; if it still fails the farmer is told the calving is recorded and which calf to add by hand. Still two writes, not one transaction (DATA-05 stays open).
- **TOOL-04:** the rule for changing the database is in `supabase/README.md` under "How to change the database".

- **CODE-05 cloud-path tests (11 December 2026):** `tests/fake-supabase.js` is an in-memory stand-in for the Supabase client (it throws on any call it does not implement), and `tests/cloud-store.spec.js` runs `js/db.js` in supabase mode against it: 14 tests covering insert, the stale-copy CONFLICT, history only ever added and never duplicated, `details` round trip, group history, deletes refused by zero rows, paddock `restDays`, paging over 2,300 animals, the import merge, and errors surfacing. `npm run test:cloud` runs just these; they also run in CI with the rest (28 tests). Not covered: rename, tasks, settings, sign-in and farm context, rpc calls. Row-level security is not modelled, so policies still need checking in the database itself.

- **DATA-01 photos in Storage (11 December 2026):** public bucket `cattle-photos` (1 MB limit, jpeg/png/webp), files at `<farm_id>/<uuid>.jpg`, insert/select/delete policies on `storage.objects` through `user_has_farm_access` (checked in SQL: a member can add to their own farm folder, not another farm's, anon cannot). `db.saveCow` uploads a new `data:` photo and stores the link in `cattle.image`; if the upload fails the photo is stored on the row as before. Old files are removed when a photo is replaced or removed or the animal is deleted. `db.movePhotosToStorage()` runs 4 seconds after the herd loads and moves old inline photos one by one (upload, read back, then update `image` guarded by `updated_at`, which is left unchanged). The service worker caches photo files (cache first), and the JSON backup embeds pictures again. Why public and not signed links: links stay valid in backups, reports and the offline copy, and the browser can cache them. **Done 11 December 2026:** the owner reloaded signed in, all 28 photos moved, and every file's md5 matched the safety copy, which was then dropped (`20261211210000_drop_cattle_photo_backup.sql`). One 55 KB file with no record is left in the bucket from a page reload mid-move; a tidy-up of files with no record is not built.

- **DATA-05 calving in one step (11 December 2026):** database function `save_cow_with_calf` (security invoker, so row-level security applies; execute for `authenticated` only) updates the cow with the `updated_at` check, inserts the calf and adds both histories in one transaction. `db.saveCowWithCalf(cow, calf)` calls it in the cloud and maps `CONFLICT` and a taken calf tag (23505, code `TAG_IN_USE`) to plain messages; local modes still save one after the other. Tested on the live database in a rolled-back block as a non-superadmin member: stale stamp and taken tag save nothing, the happy path saves cow, calf and both histories. Not tried signed in from the app. Other multi-step writes (tag rename references, imports, group moves) are still separate writes, so DATA-05 stays open.

- **DATA-06 invitations (12 December 2026):** table `farm_invitations` (farm, lower-case email, role fixed to `member`, unique per farm and email; owners and admins may view, add and cancel) and function `accept_farm_invitations()` (security definer): for the caller's own email, only if `email_confirmed_at` is set, it adds a member row, deletes the invitation, and sets `active_farm_id` when the person has none. The app calls it at the start of `_loadFarmContextNow`, so it runs on every sign-in and load; a failure is logged and ignored. In the team card, inviting an address with no account now saves an invitation and lists it under the members with a cancel button. No email is sent: the inviter tells the person. Tested in the database (rolled back, with a temporary user): outsiders, upper-case addresses, other roles and a forged `invited_by` are refused, an unconfirmed address joins nothing, a confirmed one joins once as member. Not tried from the signed-in app. **Depends on the owner's Supabase setting:** if "Confirm email" is off, anyone can sign up as an invited address and join, so keep it on.

- **DATA-02, done the small way (14 December 2026):** the brief asked for id columns (`dam_id`, `sire_id`, `paddock_ref`, `tasks.cattle_id`) and an app rewrite to link by id. Not done, on purpose: all 31 sires in the live data are free text (bulls outside the herd), so id columns do not fit, and the stated goal was only that a rename keeps its links for a member. Instead trigger `cascade_cattle_tag` on `cattle` rewrites `dam`, `sire` and `tasks.cattle_tag` on the same farm when a tag changes, and clears them (task goes to `All Active`) when an animal is deleted, in the same transaction; it bumps `updated_at` on the changed calves so stale copies are refused. `db.replaceTagReferences` is now a no-op in the cloud. Tested in a rolled-back run with a temporary `member`: rename moved 2 calves, a sire link and a task, kept history and paddock; a member's delete did nothing; an admin delete cleared the links; deleting a whole herd still works. Not done: `cattle.id` is still not exposed to the app (needed when offline saving is built), and old history text still shows the old tag.

- **Recording without signal (16 December 2026), the useful part of OFF-06:** new history entries (weights, treatments, notes; one animal or several) made with no connection go into a per-user, per-farm list in `localStorage` (`db.queueEvents`, `db.outbox`) and are sent by `db.flushOutbox()` at the next load, upserted by their own uuid, so sending twice is harmless. An entry leaves the device only after the database has it. `keepForLater()` in `js/app.js` refuses anything that changes the animal itself (moves, pregnancy results, calvings, edits), so there are no conflicts to solve and OFF-07 is not needed for this. A tag that no longer exists is reported with a Discard button. Not built: offline tasks, moves, new animals and photos. Not tried on a real phone in airplane mode.

- **Database rules for values (16 December 2026), the small version of DATA-03:** check constraints on `cattle`, `cattle_history` and `tasks` refuse impossible dates, unknown statuses or genders and negative prices (`20261216160000_check_values.sql`). Column types were left as text on purpose. Checked in a rolled-back block as a member.

- **Herd value and sell or keep (16 December 2026):** the purchase-cost card on the dashboard was replaced by "Under Withdrawal". Reports has "Herd value" (the farmer's own price table, setting `price_table`, in rand per live kg for five groups, plus a price per animal in calf) and "Sell or keep". The sums are `estimateValue()` and `saleHints()` in `js/records.js`. No market price is built in, because prices move weekly. Sources: price per live kg by weight group (AMT weekly report), Nguni calving interval of about 408 days (University of the Free State thesis). The limits 420, 460 and 500 days, and the quarter and half marks for young bulls, are our own judgement and have **not been checked with a farmer**. Left out on purpose: carcass prices, breed discounts, a fixed cull age, and any answer to "may I move cattle" under foot-and-mouth rules. The price table is part of the JSON backup.

- **Security scan fixes (17 December 2026), all findings with a code fix:** two migrations, **not applied to the live database yet, and not run against a database yet**: `20261217080000_records_stay_on_their_farm.sql` (records cannot change farm, history cannot be rewritten by anyone, deleting an account keeps the records, only a farm's name and location can be changed, a withdrawal period of 0 to 3650 days) and `20261217081000_join_farm_with_code.sql` (every membership starts as an invitation, and the invited person types its 8-character code; `find_user_by_email` and `accept_farm_invitations` are dropped). Apply both, then ship the app straight after: older app versions cannot add people once they have run. In the app: signing out works without signal, sends or asks about waiting events, and removes photos and map pictures; changing a password needs the current one; an email link asks whose account it is. Email links still use the implicit flow on purpose: PKCE links only work in the browser that asked for them, which breaks a reset link opened on another device. The local server checks the Host header, refuses framing and guards formulas in `cattle.csv`. **Owner:** switch on "Require current password when changing password" in Supabase Auth, because the app's own check can be passed by calling the API directly.

## Signed-in test on the live site, 10 December 2026 (desktop Chrome, owner account)

Passed, with a throwaway animal that was deleted afterwards: add an animal without a paddock, duplicate tag refused, HTML in a name shown as text, add and delete a history event, add a task and complete it with "Yes, record it", rename a tag (history and the task followed), delete the animal (the task's link was cleared), paddock map tiles and outlines, team list, Settings, service worker active and the offline copy saved. No console errors.

Not tested: the installed copy on a home screen, an iPhone, a second user, sign-up, password reset, CSV import and export.

The owner's 28 original photos were recovered from old git history (commit 9512ad2), resized and uploaded through the app's own form.

Data fixes made on 10 December 2026 at the owner's request (the owner's herd, by SQL): 38 animals moved from the missing paddock id `house_paddock` to `house_pasture`; one animal's missing paddock `high_field` cleared; the date of birth cleared on the 10 animals whose original records had none (they had been given the import date, 2026-05-30).

Seen once and not reproduced: after a reload the app opened on the other farm rather than the one last chosen. A second reload kept the choice.

## Known problems, not fixed

1. Signed-in testing covers one desktop session only (see above). Sign-up with email confirmation, a second user, and the installed app without signal are untested.
2. Cattle can only be moved one at a time.
3. History events cannot be edited (they can be deleted by owners and admins).
5. The user docs have no screenshots (DOC-02) and were written from the code.
6. Map tile caching relies on the tile servers allowing it; their terms for caching were not checked.

## Decisions taken while the owner was away

- The build step and module split (CODE-01 to CODE-11) are deferred: a risky rewrite with little value to farmers right now. Offline work that depended on it can be done without a build step.
- "Paddock" is the word used in the app and docs ("camp" mentioned once). Not yet checked with a farmer.
- MIT licence in the owner's name.
- Demo farm is "Marula Creek Demo Farm", at an invented spot in the Free State.

## Next steps, in order

1. Owner: sign in on the live site and try the quick start (https://cattle.seagers.co.za/help/quick-start.html), then install it on a phone and open it with flight mode on. Report anything that fails.
2. Screenshots for the docs (DOC-02), once the owner has confirmed the screens.
3. Offline saving: an outbox and sync (OFF-06, OFF-07), only after step 1.
4. Data model (brief 03): photos to storage, stable animal ids, real date types.
5. Features (brief 07), after talking to farmers: bulk moves first.
6. Website page (brief 10).

## Needs the owner

- Privacy notice and terms: fill in the placeholders (operator name and contact, hosting region, deletion reply time, minimum age, governing law) and have them reviewed before publishing.
- Supabase dashboard: switch on leaked-password protection; decide whether email confirmation stays on.
- Purge the old commits GitHub still keeps (delete and recreate the repository, or ask GitHub Support).
- Farmer interviews (FEAT-01), a real-phone test (OFF-10), the future of local-server mode (REPO-08), superadmin access rules (DATA-09).
- Install Docker Desktop if a full schema dump is wanted (TOOL-02).

## How the work was run

- Sub-agents on cheaper models did the work in parallel, each owning a fixed set of files; one writer at a time on `js/app.js`, `js/db.js`, `index.html` and `css/`.
- After each wave: `node --check`, a browser check in local mode (`PORT=4399 node server.js`, then `git checkout data/`), push to `main`, confirm production.
- Tracker: edit `docs/handoff/tracker/status.json`, run `node docs/handoff/tracker/build.js`, republish `index.html` to the artifact. Read the live artifact first if the owner may have edited it on the page.
