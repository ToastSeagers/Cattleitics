# 09 - Repo cleanup and local-server mode

**Goal**

Turn the Cattleitics repo into a clean, public, multi-farm open-source project. That means: a real licence, a package.json that describes the app honestly, no real farm data or farm-specific branding in the tracked files, smaller images, a server that is safe to run on a laptop, a README that matches what the app actually does, and a basic CI check. The Glenthorpe demo data and the local Node server both need an owner decision before they change (see REPO-03 and REPO-08).

**Why it matters**

The repo is public and says it is "Glenthorpe" throughout, but the data inside it looks like a real farm's herd records, with GPS coordinates, suppliers and purchase prices. The local server also has no authentication and answers requests from any web page the owner visits, so the current state carries both a privacy and a data-loss risk.

## Current state

**Repo and working tree**

- Branch `fix/security-and-data-loss`. 47 tracked files (`git ls-files`). Working tree is not clean: `.gitignore` (one line removed, the `*.sql` entry that is in HEAD at line 6), `js/app.js` and `js/db.js` are modified, and `supabase/` is untracked (README.md, audit.sql, history/, migrations/).
- No `LICENSE`, `.github/`, CI, `CONTRIBUTING`, issue templates, `.editorconfig`, `.gitattributes`, `vercel.json` or `package-lock.json`.
- Line endings: the index stores LF for all 15 text files, but the working copy is CRLF (`git ls-files --eol`). There is no `.gitattributes` to say which is correct.

**File sizes (bytes)**

- Non-image tracked files: 16 files, 389,534 bytes in total. Largest: `js/app.js` 141,123; `index.html` 65,130; `data/cattle.json` 49,549; `css/styles.css` 43,349; `js/db.js` 37,410; `js/mockData.js` 12,350; `server.js` 19,312; `README.md` 6,028; `data/cattle.csv` 6,091; `Glenthorpe_Cattleitics.bat` 3,439; `data/paddocks.json` 3,222; `data/tasks.json` 1,310; `data/settings.json` 910; `package.json` 263; `.gitignore` 44; `.vscode/settings.json` 4.

**Images (`assets/images/`)**

- 31 files, 20,722,403 bytes in total (about 19.8 MiB), which is over 97% of the repo.
- 26 PNG and 5 JPG. The animal photos are 779 to 1,200 px wide PNGs, and only `10_R-Mary.jpg`, `11_R-Yin.jpg`, `12_R-14-Chip.jpg`, `8_R-Mama ka Socks.jpg` and `9_R-Enocent.jpg` are JPG.
- Largest: `15_V20-6-Beauty.png` 1,159,744; `V20-4-Batgirl.png` 1,134,123; `17_V20-5-Sara.png` 1,083,990; `3_R-Brinjal.png` 1,005,611; `16_V20-2-Brandy.png` 981,475.
- Generic cow images are 1024 x 1024 PNGs: `nguni_cow.png` 622,078; `brahman_cow.png` 581,807; `bonsmara_bull.png` 547,746.
- References: no file is strictly unreferenced. 28 animal photos are referenced only from `data/cattle.json` (for example line 21, `5_R-Mashiya.png`). The other 27 of the 55 animal records have an empty `image` field. The three generic images are referenced from code: `nguni_cow.png` at `index.html:566`, `js/app.js:1002, 1086, 1191, 1318, 1371, 1450, 2183` and `js/mockData.js:61, 115, 140, 166`; `brahman_cow.png` at `js/mockData.js:88, 191`; `bonsmara_bull.png` at `js/mockData.js:34, 216`.

**Branding and farm-specific strings (case-insensitive)**

- "Glenthorpe": `Glenthorpe_Cattleitics.bat:3, 5, 43, 94`; `README.md:56`; `css/styles.css:2`; `js/app.js:2` (header) and `js/app.js:874` (default farm name `'Glenthorpe Farm'`); `js/mockData.js:2, 136, 162, 187, 274, 279, 288`; `server.js:2, 219, 493`; `package.json:2` (name) and `package.json:4` (description); `data/settings.json:2` (`farm_name`); 39 rows in `data/cattle.csv` and 39 lines in `data/cattle.json` (supplier `Homebred (Glenthorpe)`).
- "Toast Seagers" as a performer name: `data/cattle.json:58, 442`; `js/mockData.js:36, 38, 63, 64, 66, 90-93, 117, 142-144, 168-169, 193-194, 218` (18 lines). Placeholder text at `index.html:885` ("e.g. Toast Seagers or Vet").
- Named real-world sources: `js/mockData.js` names "Sernick Bonsmaras" (line 30), "Eastern Cape Brahman Breeders" (84), "Kowie River Stud" (117), "Bathurst Auction" (63), "Salem Livestock Farms" (194), "Alexandria Weaner Sale" (218). `data/cattle.csv` suppliers include "Rodney" (10 rows) and "Andrew van Kerken" (1 row).

**Data folder (`data/`)**

- `cattle.json`: 55 animal records, with full history, purchase and sale prices (ZAR), suppliers and dates. `cattle.csv`: header plus 55 rows (56 lines). `tasks.json`: 4 tasks. `settings.json`: `farm_name` "Glenthorpe Farm" and 4 paddocks. `paddocks.json`: 6 paddocks with polygon coordinates to 14 decimal places, for example "North Ridge Pasture" starting at -33.36100085853866, 26.49312257766724.
- The same kind of coordinates appear in `js/mockData.js:8-11` and in `server.js:27-30` (`DEFAULT_PADDOCKS`). These are the four demo paddocks.
- These files look like real farm records. The owner must confirm this.
- **Local mode overwrites tracked files during normal use.** `server.js` writes `data/paddocks.json` on first start if it is missing (lines 34-36). `GET /api/data` can rewrite `data/cattle.json` and touch `data/cattle.csv` when the CSV is newer (lines 300, 302). `POST /api/save` writes `cattle.json` and `cattle.csv` (lines 314-315). `POST /api/tasks` writes `tasks.json` (line 125). `POST /api/settings` writes `settings.json` (line 164). `POST /api/paddocks` writes `paddocks.json` (line 198). So using the app in local mode makes these tracked files dirty.
- Browser demo seed: `js/mockData.js:274-279` loads the Glenthorpe herd and tasks into IndexedDB when the browser store is empty. `js/app.js:2562` has a demo-data button.

**`package.json`**

- `name` is `glenthorpe-cattleitics` (line 2). `version` 1.0.0 (line 3). `description` is "Premium Offline-First Cattle Herd Management App for Glenthorpe Farm" (line 4), which is wrong on two counts (not offline-first, and farm-specific). `main` is `index.html` (line 5).
- `scripts`: `dev` and `start` are both `node server.js` (lines 7-8). There are no lint, test, format or build scripts.
- No `dependencies`, no `devDependencies`, no `license`, no `repository`, no `bugs`, no `homepage`, no `engines`, no `private`, no `author`.

**`server.js` (500 lines)**

- Constants: `PORT = 3000` (line 13); data paths (lines 14-19).
- Startup: creates `data/` (22-24); seeds `paddocks.json` (34-36).
- CORS on every response: `Access-Control-Allow-Origin: *` (line 57), with `Allow-Methods` GET, POST, OPTIONS and `Allow-Headers` Content-Type (lines 58-59). OPTIONS returns 200 (61-65).
- Routes:
  - `GET /api/data` (70-81). Calls `syncCattleDatabase()`, which can merge `cattle.csv` into `cattle.json` (270-308).
  - `POST /api/save` (84-100). Reads the body with no size limit (line 86), parses it as JSON without checking Content-Type, and writes `cattle.json` and `cattle.csv` (314-315).
  - `GET` and `POST /api/tasks` (103-134). Writes `tasks.json` (125) without validation.
  - `GET` and `POST /api/settings` (137-173). POST sets any key to any value (lines 163-164).
  - `GET` and `POST /api/paddocks` (176-207). GET falls back to `DEFAULT_PADDOCKS` (line 178). POST writes `paddocks.json` (198) without validation.
  - `POST /api/shutdown` (210-235). Runs a sync, replies, then calls `process.exit(0)` after 500 ms (lines 226-228). There is no authentication.
  - Static files (239-264). Any other request, of any method, is served from the project folder. There is no directory listing, and the MIME type comes from the extension.
- Risks:
  - **Any web page can read the herd.** With `Allow-Origin: *`, a page on any site the owner visits can `fetch('http://localhost:3000/api/data')` and read the response.
  - **Any web page can overwrite the herd.** `POST /api/save` and `POST /api/shutdown` accept a `text/plain` body, which is a "simple" request needing no preflight. A cross-site form or script can write `cattle.json` or stop the server.
  - **Bound to all interfaces.** `server.listen(PORT, ...)` at line 491 has no host argument, so Node listens on every network interface. The server is reachable from the LAN.
  - **Static serving exposes the whole project.** The check at lines 242-249 is `filePath.startsWith(__dirname)`, a prefix test. Requests can reach `/.git/...` (repo history and config), `/data/...`, and `/server.js`. A sibling folder whose name starts with "Cattleitics" would also pass the prefix test.
  - **No body size limit.** Lines 86, 121, 155 and 194 accumulate the body without a cap.
  - **CSV parsing.** `parseCSVRow` (472-488) drops doubled quotes inside values. `parseCSVSpreadsheet` upper-cases tag IDs (line 428), so mixed-case tags in `cattle.json` will not match and create duplicates.
  - `url.parse` (line 53) is deprecated.

**`Glenthorpe_Cattleitics.bat` (97 lines)**

- Changes to its own folder, looks for `node.exe` in three install paths and on PATH (lines 10-38).
- If Node is missing, it tells the user to open `index.html` for "Offline Browser Mode", which "saves records in the browser's cache" (lines 41-52), and offers to open nodejs.org (67-70).
- If Node is found, it opens `http://localhost:3000` in the browser (line 88) before the server is up, then runs `node server.js` (line 91). It pauses at the end (96).
- Every user-visible string is Glenthorpe-branded (lines 3, 5, 43, 94).

**`data/` is not a real database.** It is the local-mode store. The browser stores records there only when served from `localhost` (`js/db.js:24-27`, `isLocalServer`).

**Hosting and supporting files**

- Remote: `https://github.com/ToastSeagers/Cattleitics.git`.
- `index.html` loads Font Awesome from cdnjs (line 8, no SRI), supabase-js unversioned `@2` from jsDelivr (line 11, no SRI) and Leaflet from unpkg (lines 14-15, with SRI). The local mode therefore needs internet on every load.
- Supabase project URL and publishable key are hard-coded in `js/db.js:12-13` and again in `js/app.js:35-37`. The key is designed to be public, but the duplication is a maintenance risk.
- `supabase/README.md` says the live database differed from the committed SQL, and the 2026-12-05 migration fixes six audit findings. Until the migration is applied, the "no one sees another farmer's records" claim is not proven.

**`.gitignore` (HEAD, 6 lines)**

- `node_modules/`, `package-lock.json`, `*.log`, `*.zip`, `*.sql`. The working copy drops `*.sql` (so `supabase/*.sql` becomes trackable).
- `package-lock.json` is ignored. Fine while there are no dependencies. Once dependencies are added, commit the lock file.

**`.vscode/settings.json`**

- Contents: `{}` (4 bytes). Nothing useful. It is tracked, and it is the only file in the repo that is not LF in the index.

**`README.md` (127 lines): claims that are wrong or out of date**

- Line 18, "Works Offline Too ... keeps working": wrong. There is no service worker and no offline sync. `file://` mode (`js/db.js:73`, IndexedDB) is a separate empty store with no sync. It is seeded with the Glenthorpe demo herd.
- Line 17, "Offline Image Uploader": the name is misleading. Uploads need the app to be online in cloud mode.
- Line 13, CSV import "to quickly migrate": now merges by tag and keeps photos and history (`js/db.js:466`, `server.js:321-367`). Say so.
- Line 48-50, "without an internet connection": local mode still loads Font Awesome, supabase-js and Leaflet from CDNs (`index.html:8, 11, 14-15`), so the page does not work offline.
- Line 61, "changes merge automatically while preserving photos and history": true only for tags that already exist. Unknown tags from Excel get `image: null` (`server.js:350-353`). Tag case matters (see `server.js:428`).
- Line 58, "Your data is saved as physical files": true in local mode only, and only on localhost (see above).
- Line 100, "Each farmer's data is completely isolated": the model is multi-farm (`js/db.js:6-7`: "Data belongs to farms, not individual users"). Members of a farm share data. Fix the wording.
- Line 114, "Cloud backups ... with row-level security": the 2026-12-05 audit found six policy and function problems (`supabase/README.md`). Do not claim this until the migration is applied and checked.
- Line 56, the launcher name `Glenthorpe_Cattleitics.bat`.
- Line 125-127, "MIT": no LICENSE file exists.
- Line 121-123, "Contributing": no CONTRIBUTING or SECURITY file.
- Missing: how to run `npm start`, port 3000, what `data/` contains and that it is gitignored (it is not), and the `supabase/` folder.

**Other repo facts**

- No tests, no lint config, no formatter config, no CI.
- `js/app.js` is 141 KB in one file, and `js/db.js` is 37 KB. Not a cleanup item here, but worth noting.

## Tasks

### REPO-01 Add a LICENSE file

- **What to change:** Add a `LICENSE` file at the repo root with the standard MIT text. Use the copyright holder name the owner chooses (ask before writing it). Keep the year as 2026.
- **Files:** `LICENSE` (new), `README.md` (line 125-127 already says MIT, so only check the wording matches).
- **Done when:** `LICENSE` exists and begins with "MIT License", `git ls-files LICENSE` lists it, and the README licence section matches the file.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### REPO-02 Fix package.json

- **What to change:** Set `name` to `cattleitics`. Replace `description` with a neutral one-liner that is not farm-specific and does not say "offline-first". Set `"license": "MIT"`, `"repository"` and `"bugs"` to `https://github.com/ToastSeagers/Cattleitics`, `"engines": { "node": ">=18" }`, and `"private": true` if the owner does not want it published to npm. Keep `start` and `dev` as `node server.js`. Do not add dependencies.
- **Files:** `package.json` (lines 2-4 change; add the new fields).
- **Done when:** `npm pkg get name description license repository engines` returns the new values; `git grep -i glenthorpe -- package.json` returns nothing; `npm start` starts the server (check the log line, then stop it).
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** REPO-01

### REPO-03 Decide on and replace the real farm data in data/

- **What to change:** Owner decision first: may the Glenthorpe records stay public at all? If not, replace the tracked files `data/cattle.json`, `data/cattle.csv`, `data/tasks.json`, `data/settings.json` and `data/paddocks.json` with small, generic demo versions (about 5 fictional animals, 2 or 3 tasks, 2 or 3 paddocks with fictional coordinates in a neutral location). Then either (a) add `data/*.json` and `data/*.csv` to `.gitignore` and have `server.js` create them from `data/*.example.*` on first start, or (b) keep the demo files tracked and say in the README that they are demo data. Do not change git history in this task.
- **Files:** `data/*` (all five files), `.gitignore`, `server.js` (lines 14-19 and 34-36 if option (a)), `README.md:58`.
- **Done when:** `git grep -i glenthorpe -- data` returns nothing; no coordinates in `data/paddocks.json` match the ones in `js/mockData.js:8-11` or `server.js:27-30`; `npm start` on a fresh clone creates the data files and then `git status` shows only the new example files, not the data files (option a); the owner has recorded the decision in the PR description.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none (owner decision is a blocker)

### REPO-04 Replace the built-in demo herd and paddock coordinates

- **What to change:** In `js/mockData.js`, replace `MOCK_CATTLE` (8 animals, lines 14-220) and `MOCK_TASKS` with fictional records using generic names and tags (keep the data shape). Replace the four paddock polygons at `js/mockData.js:8-11` and the identical ones at `server.js:27-30` with one shared set of fictional coordinates (a clearly fictional polygon, for example in the Gulf of Guinea or a made-up point near 0,0). Remove the supplier names listed in the "Current state" section and replace them with generic ones. Change `'Glenthorpe Farm'` (`js/mockData.js:288`) to `'Demo Farm'`.
- **Files:** `js/mockData.js`, `server.js` (lines 26-31)
- **Done when:** `git grep -n -E "Sernick|Kowie|Salem|Bathurst|Alexandria|Eastern Cape|Toast Seagers|Glenthorpe"` in `js/` returns nothing; the demo load still populates an empty IndexedDB store (open `index.html` in a browser, check the demo count in the console); `node --check js/mockData.js` passes.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none (can run in parallel with REPO-03)

### REPO-05 Shrink and convert the images

- **What to change:** Owner decision first: do the animal photos stay in the repo at all? If yes, write a one-off script (in `scripts/`, not run on a server) that converts each PNG and JPG in `assets/images/` to JPG (quality about 80, progressive) or WebP, with the longest side capped at 1200 px, and keeps the same base name with the new extension. Update every `image` path in `data/cattle.json` (or the demo file from REPO-03) and the three generic paths in `index.html:566`, `js/app.js` and `js/mockData.js`. Delete the old PNG and JPG files with `git rm` only after the new ones are committed.
- **Files:** `assets/images/*` (31 files), `data/cattle.json` (or demo file), `index.html:566`, `js/app.js` (lines 1002, 1086, 1191, 1318, 1371, 1450, 2183), `js/mockData.js` (lines 34, 61, 88, 115, 140, 166, 191, 216), new `scripts/shrink-images.js`.
- **Done when:** total size of `assets/images/` is under 6 MB (currently 20,722,403 bytes); no file is over 300 KB; every path referenced in the files above exists (write a quick check with `git grep` and `test -f`); the app renders the cards and the pedigree/profile images in a browser.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** REPO-03 (the photo decision)

### REPO-06 Remove Glenthorpe and single-farm branding

- **What to change:** Rename `Glenthorpe_Cattleitics.bat` to `Cattleitics_Launcher.bat` (keep CRLF line endings). Change the titles and echo strings in the launcher to "Cattleitics" (lines 3, 5, 43, 94). Change the header comments in `css/styles.css:2`, `js/app.js:2`, `js/mockData.js:2` and `server.js:2`. Change the server log strings `server.js:219, 493` to "Cattleitics". Change the default farm name in `js/app.js:874` from `'Glenthorpe Farm'` to `'My Farm'` in both branches. Replace the placeholder `index.html:885` "Toast Seagers" with "e.g. Vet name or farm worker". Update the README launcher reference (REPO-11 covers the full README).
- **Files:** `Glenthorpe_Cattleitics.bat` (renamed), `README.md:56`, `css/styles.css:2`, `js/app.js:2, 874`, `js/mockData.js:2, 274, 279, 288`, `server.js:2, 219, 493`, `index.html:885`, `data/cattle.csv` and `data/cattle.json` (only if REPO-03 keeps them tracked).
- **Done when:** `git grep -i glenthorpe` returns nothing in the working tree (history excepted); `git grep -i "toast seagers"` returns nothing outside the README author credit; double-clicking the renamed launcher still starts the server (manual check).
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** REPO-03, REPO-04

### REPO-07 Harden server.js (interim, before retirement)

- **What to change:** In `server.js`: (1) bind to the loopback address: `server.listen(PORT, '127.0.0.1', ...)` at line 491. (2) Remove `Access-Control-Allow-Origin: *` at line 57. Allow only the origin `http://localhost:3000` if it is needed at all. Remove the CORS headers entirely if the browser UI is served from the same origin, which it is. (3) Reject any POST whose `Content-Type` is not `application/json`, with 415, for `/api/save`, `/api/tasks`, `/api/settings`, `/api/paddocks` and `/api/shutdown`. Check the `Origin` or `Referer` header is `http://localhost:3000` or `http://127.0.0.1:3000` on all POSTs. (4) Add a body size cap (for example 5 MB) at lines 86, 121, 155 and 194 and return 413 when exceeded. (5) Replace the static prefix check (lines 242-249) with an allow-list: serve only `index.html`, `css/`, `js/`, `assets/`, and `favicon` if present. Return 404 for `/.git/`, `/data/`, `/server.js`, and any other path. (6) Replace `url.parse` with `new URL(req.url, 'http://127.0.0.1')`.
- **Files:** `server.js`
- **Done when:** with the server running, `curl -i http://127.0.0.1:3000/.git/config` returns 404; `curl -i -X POST -H "Content-Type: text/plain" --data "[]" http://127.0.0.1:3000/api/save` returns 415; `curl -i -X POST -H "Origin: https://example.com" -H "Content-Type: application/json" --data "[]" http://127.0.0.1:3000/api/save` returns 403; a 6 MB body returns 413; the app still loads, lists cattle, and saves a change in local mode. (Run these in a test on a scratch copy, not on the owner's data.)
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### REPO-08 Decide the future of local-server mode and the launcher

- **What to change:** Owner and maintainer decision: recommend retiring local-server mode once the offline-first (browser-only, sync-capable) storage lands. Until then, keep it under REPO-07 hardening. When retiring, remove `server.js`, the `.bat` launcher, the `scripts` entries in `package.json`, the `/api/*` calls in `js/db.js` (lines 39, 354-669 and the `isLocalServer` branch at lines 24-27), the "Shutdown Server" sidebar link (`index.html:209`, `js/app.js:2125-2140`), and the local-mode rows in the README. Record the decision in `docs/handoff/` as a short follow-up file, not in the code.
- **Files:** `server.js`, `Cattleitics_Launcher.bat`, `package.json`, `js/db.js`, `js/app.js`, `index.html`, `README.md`
- **Done when:** the decision is recorded and agreed by the owner; if retirement goes ahead, `git grep -n "/api/"` returns nothing; the app still loads in cloud mode and in browser-only mode (manual check).
- **Size:** M
- **Suggested model:** opus
- **Depends on:** REPO-07 (interim hardening), and the offline-first storage work (outside this brief)

### REPO-09 Add .gitattributes, .editorconfig and tidy housekeeping files

- **What to change:** (1) Add `.gitattributes` with `* text=auto eol=lf`, `*.bat text eol=crlf`, `*.png binary`, `*.jpg binary`, `*.webp binary`. Do not renormalise the whole repo in this task; run `git add --renormalize` in its own commit and check the diff. (2) Add `.editorconfig` with `root = true`, `indent_style = space`, `indent_size = 4` for `*.js`, `*.html`, `*.css`, `*.json`, `*.js` `end_of_line = lf`, `*.bat` `end_of_line = crlf`, `trim_trailing_whitespace = true`, `insert_final_newline = true`. (3) Delete `.vscode/settings.json` if it stays empty (or leave it with a single `"editor.formatOnSave": true` if the owner wants it). (4) In `.gitignore`, keep `*.sql` removed only if `supabase/*.sql` is to be tracked; otherwise restore it and add a `!supabase/**/*.sql` exception. Decide with the owner, then commit the `supabase/` folder (currently untracked).
- **Files:** `.gitattributes` (new), `.editorconfig` (new), `.vscode/settings.json`, `.gitignore`, `supabase/` (untracked)
- **Done when:** a fresh clone has LF in the index and the working copy, except `.bat` (CRLF); `git check-ignore -v supabase/migrations/2026-12-05_security_fixes.sql` returns nothing (so it is trackable); `git status` shows `supabase/` once the owner has decided.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### REPO-10 Add a basic GitHub Actions check

- **What to change:** Add `.github/workflows/ci.yml` that runs on `push` and `pull_request`, uses `actions/checkout` and `actions/setup-node` (Node 20), and runs: `node --check server.js`; `node --check js/app.js`, `js/db.js`, `js/mockData.js`; a JSON parse of every file under `data/` (`node -e` with `JSON.parse`, skipping `cattle.csv`); and a `git grep -i glenthorpe` guard that fails if the string appears outside `docs/` and `.git/` (only after REPO-06 is merged). Do not add a deploy step.
- **Files:** `.github/workflows/ci.yml` (new)
- **Done when:** the workflow runs green on a pull request; a deliberate syntax error in `js/db.js` on a scratch branch makes it fail.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** REPO-02, REPO-06, REPO-09

### REPO-11 Correct the README

- **What to change:** Rewrite the sections called out in "Current state" (README:13, 17, 18, 48-50, 56, 58, 61, 100, 114, 121-127). Specifically: remove the "Works Offline Too" claim and say that browser-only mode (`file://`) is a separate, unsynced store; say local mode needs internet for the CDN scripts; say CSV import merges by tag and keeps photos and history; say data belongs to farms, not individual users; do not claim row-level security until the migration is applied and checked; add a line that `data/` holds local-mode files and is gitignored (once REPO-03 is done); add `npm start`, port 3000 and the `supabase/` folder; rename the launcher reference (REPO-06); keep the GitHub link.
- **Files:** `README.md`
- **Done when:** every factual sentence is traceable to a file and line in this brief (or the code after the tasks above); `git grep -i glenthorpe README.md` returns nothing; the README renders on GitHub with no broken links (check the three external links by hand).
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** REPO-01, REPO-03, REPO-06

### REPO-12 Add SECURITY.md and CONTRIBUTING.md

- **What to change:** Add a short `SECURITY.md` that says how to report a vulnerability (use GitHub private vulnerability reporting or the owner's email, which the owner supplies), what is in scope, and that the local server is for personal use on localhost only. Add a short `CONTRIBUTING.md`: how to run `npm start`, how to run the CI checks locally, where the data files live, and that PRs should not include real farm data or photos. No issue templates in this task.
- **Files:** `SECURITY.md` (new), `CONTRIBUTING.md` (new)
- **Done when:** both files exist, link from the README, and contain no real names, emails or coordinates.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** REPO-01, REPO-07, REPO-11

## Out of scope

- **Rewriting git history to remove the Glenthorpe data and photos.** This is destructive (it needs `git filter-repo` or similar and a force push), it breaks existing clones and forks, and it does not remove copies already cached by GitHub or search engines. It needs the owner's explicit go-ahead, and is a separate task. Do not start it under this brief.
- Building the offline-first (browser-only, sync-capable) storage. This is a separate brief; REPO-08 depends on it.
- Applying or re-auditing the Supabase migration `supabase/migrations/2026-12-05_security_fixes.sql`. It lives on the security branch.
- Splitting `js/app.js` (141 KB) or adding a test framework.
- Changing the Vercel deployment or the Supabase project.
- Any change to the owner's real data in `data/` on the owner's machine. The tasks above change tracked files only, and the owner keeps the originals.

## How to verify the whole brief

Run these from the repo root after all tasks are done. None of them starts the server against the owner's data.

1. `git status` is clean except for the intended changes, and `git ls-files | wc -l` is the expected count.
2. `git grep -i glenthorpe` returns nothing (except in `docs/handoff/`, which may describe the old state).
3. `git grep -i "toast seagers"` returns nothing except the README author credit (if kept).
4. `git grep -n -E "Sernick|Kowie|Salem|Bathurst|Alexandria"` returns nothing.
5. `du -cb assets/images/* | tail -1` shows under 6,000,000 bytes.
6. `node --check server.js` and `node --check js/app.js` (plus `js/db.js` and `js/mockData.js`) pass.
7. `npm pkg get name license repository engines` returns the new values; `npm start` starts on 127.0.0.1 only (`netstat -ano | findstr 3000` shows `127.0.0.1:3000`).
8. The security checks in REPO-07 pass against a scratch copy of the repo.
9. `.github/workflows/ci.yml` passes on a pull request.
10. Open `index.html` in a browser with no server: the demo data loads and the map renders (Leaflet and Font Awesome need internet).
