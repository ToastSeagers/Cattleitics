# 04 — Offline first: an app that works in the paddock

**Goal**
The app opens and is fully usable on a phone with no signal, and changes made offline reach the cloud by themselves when the signal returns.

**Why it matters**
The people this is for record things standing next to the animal, often with no coverage. The README promises offline use, but today the app cannot even load without a connection. This is the single biggest gap between what the product says and what it does.

**Current state**
- No service worker and no web app manifest. `index.html` loads Font Awesome, supabase-js and Leaflet from CDNs, so a cold start needs the network.
- `js/db.js` has an "offline" mode, but it is a separate, empty IndexedDB that is only used when there is no session. It never syncs with Supabase. A signed-in user who loses signal gets errors.
- Every action calls `loadAppState()`, which refetches everything from the server.
- Photos are compressed in the browser already (`compressImage` in `js/db.js`), which helps.
- Map tiles come from online tile servers; check which providers are used in `js/app.js` (`L.tileLayer` calls) and what their terms say about caching.

## Recommended design (to be confirmed in OFF-01)

1. The browser's IndexedDB is the store the screens read from and write to, always.
2. Every change is also appended to an outbox. A sync loop sends the outbox to Supabase when online and pulls rows changed since the last sync.
3. Records carry a client-generated UUID, `updated_at` and `deleted_at` (soft delete), so creates and deletes made offline can be merged.
4. Conflicts: last write wins per record for plain fields; history entries are append-only so they never conflict.
5. A small status indicator shows: all changes saved / N changes waiting / offline.

Keep it hand-rolled and small unless OFF-01 finds a library that clearly fits a no-framework app.

## Tasks

### OFF-01 Decide the sync design
- **What to change:** Write a two-page design note in `docs/offline-design.md` covering: the local schema, the outbox format, pull strategy (per table `updated_at > last_sync`), conflict rules per record type, soft deletes, what happens on sign-out and farm switch, photo upload queue, storage limits on phones, and how the design is tested. Compare a hand-rolled approach with one or two existing sync libraries and recommend one. List the database changes it needs so brief 03 can include them.
- **Files:** `docs/offline-design.md` (new)
- **Done when:** The owner has read and approved the note.
- **Size:** M
- **Suggested model:** opus
- **Depends on:** none

### OFF-02 Serve every dependency from the app itself
- **What to change:** Stop loading libraries from CDNs. With the build step from brief 05 in place, install Leaflet and supabase-js as npm packages, and replace the Font Awesome CDN stylesheet with only the icons in use (inline SVG or a subset).
- **Files:** `index.html`, `package.json`, source modules
- **Done when:** With third-party hosts blocked in dev tools (map tile hosts aside), the app loads and works.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CODE build-step task in brief 05

### OFF-03 Make it installable
- **What to change:** Add `manifest.webmanifest` (name, short name, icons 192 and 512 plus maskable, theme and background colours, `display: standalone`, start URL) and the matching meta tags. Add an "Install on your phone" hint in Settings.
- **Files:** `manifest.webmanifest`, `index.html`, icons under `assets/`
- **Done when:** Chrome on Android offers "Add to Home screen" and the app opens without browser chrome.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### OFF-04 Cache the app shell with a service worker
- **What to change:** Add a service worker that precaches the built HTML, CSS, JS and icons, serves them cache-first, and updates in the background with a "new version available, reload" prompt. Do not cache Supabase API responses in the service worker; data lives in IndexedDB.
- **Files:** `sw.js` (or the build tool's PWA plugin config), app entry module
- **Done when:** After one online visit, the app opens in airplane mode to the sign-in or herd screen.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** OFF-02

### OFF-05 Read from the local store
- **What to change:** Introduce a local repository layer over IndexedDB that mirrors cattle, history, tasks, paddocks and settings for the active farm. Screens read only from it. A sync pull fills it after sign-in and on reconnect. Keep the Supabase session available offline (it is already in local storage) so a signed-in user is not bounced to the login screen.
- **Files:** `js/db.js` split into `local-store`, `remote`, `sync` modules
- **Done when:** Sign in online, go to airplane mode, reload: the herd, map polygons and tasks all show.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** OFF-01, OFF-04, DATA-02

### OFF-06 Write through an outbox
- **What to change:** Every create, update and delete writes to the local store and appends to an outbox. The sync loop drains the outbox in order, with retry and backoff, and marks entries done. Add the status indicator.
- **Files:** sync module, header UI
- **Done when:** In airplane mode: add an animal, log an event, move an animal, complete a task. Turn the network on: within a minute all four appear in Supabase, once each.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** OFF-05

### OFF-07 Conflicts and deletes
- **What to change:** Implement the conflict rules from OFF-01, including soft deletes and the case where one device edits an animal another device deleted. Show the user a plain message when their change lost.
- **Files:** sync module, `supabase/migrations/*` (`deleted_at`, `updated_at` triggers)
- **Done when:** A written test script with two devices covers edit/edit, edit/delete and delete/edit, and each ends in the documented state.
- **Size:** L
- **Suggested model:** opus to review the rules, sonnet to implement
- **Depends on:** OFF-06

### OFF-08 Photos offline
- **What to change:** Store a newly taken photo as a blob in IndexedDB, show it immediately, and upload it from the outbox when online. Cache viewed photos for offline display within a size budget.
- **Files:** sync module, photo UI
- **Done when:** A photo taken in airplane mode shows on the card straight away and is in Supabase Storage after reconnecting.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** OFF-06, DATA-01

### OFF-09 The map without signal
- **What to change:** Paddock polygons must draw offline (they are data). For the background imagery, check the tile providers' terms first. If caching is allowed, cache tiles the user has already viewed for their farm area, with a size cap. If not, show polygons on a plain background with a note.
- **Files:** map module, service worker
- **Done when:** In airplane mode the paddock map shows boundaries and head counts, and either cached imagery or the plain background.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** OFF-04

### OFF-10 Test on a real phone
- **What to change:** Run a scripted field test on a mid-range Android phone: install, sign in, airplane mode for a day of typical use (20 actions, 5 photos), reconnect. Record timings, storage used and anything confusing.
- **Files:** `docs/offline-field-test.md`
- **Done when:** The test passes with no lost or duplicated record, or each failure has a task.
- **Size:** M
- **Suggested model:** sonnet to script it; the owner or a farmer runs it
- **Depends on:** OFF-07, OFF-08, OFF-09

### OFF-11 Retire the old modes
- **What to change:** Remove the `server` and old `offline` branches from the storage layer and delete `server.js` and the batch file (see brief 09). Keep a way to run the app locally against a development Supabase project.
- **Files:** storage modules, `server.js`, `OriginalFarm_Cattleitics.bat`, `README.md`
- **Done when:** There is one code path for storage, and the README describes one way of using the app.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** OFF-06

## Out of scope
Native apps. Background sync while the app is closed (nice to have later).

## How to verify the whole brief
OFF-10 passes on a real phone.
