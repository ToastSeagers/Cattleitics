# Progress record

Last updated: 5 December 2026, end of the first autonomous session. Work is paused at the owner's request. Nothing is running.

Read this first when picking the project up again. The per-task status is in the tracker (`docs/handoff/tracker/status.json`, published at https://claude.ai/artifact/LNe7i9k6bXAJigzGvc629G).

## Where things stand

- `main` is pushed and is what https://cattleitics.vercel.app serves. CI passes. No open branches or pull requests.
- The live Supabase database (project ref `pgerylvrwlyhviptwtym`) has three migrations applied, all in `supabase/migrations/` with CLI names and recorded in the live migration history.
- The Supabase CLI is installed in the repo (`npx supabase`), logged in and linked. A schema dump (`db dump`) needs Docker, which is not installed.

## Done and deployed

- **Release:** security and data-loss fixes merged (PR 1).
- **Database:** superadmin self-promotion blocked, members view obeys row rules, email lookup restricted, farm creation through `create_farm()` only, function search paths pinned, anonymous access to helper functions closed, indexes added, and a guard so only an owner can add, change or remove owners and admins and a farm always keeps one owner. Each was tested in a rolled-back transaction as owner, admin, member and outsider.
- **Repo:** real farm data and photos replaced with a fictional demo farm (old git history still holds the real data), licence, CI, SECURITY and CONTRIBUTING, true README, hardened local server, security headers with a content security policy, pinned libraries with integrity hashes, keep-alive job (Mondays and Thursdays).
- **Bugs:** BUG-01 to BUG-26 (BUG-15 password reset needs a real email to test; BUG-26 item 6 is partial).
- **UI:** bottom tab bar, phone layouts, touch targets, form input types, contrast, wording, breed lists, toasts and inline errors in place of pop-ups, a confirm dialog, accessible modals, saving and offline feedback, map controls on a phone, undo for deletes and task completion, empty states, safer settings, a short in-app guide.
- **Docs:** `docs/user/` holds the style guide, index, quick start, 15 how-to pages, CSV guide, backups, troubleshooting, FAQ, glossary, and drafts of the privacy notice, terms, four "making it useful" guides and a one-pager.

## What has NOT been tested

- **Nothing has been tested while signed in to the cloud app.** All browser testing was in local-server mode on a phone-sized screen, plus loading the sign-in screen in cloud mode. Database rules were tested by simulation only. The first thing to do next is sign in on the live site and walk through the quick start (`docs/user/quick-start.md`).
- Offline (IndexedDB) mode, real phones, screen readers, password reset by email, two people editing at once, herds over 1000 animals.
- The user docs were written from the code, not from a click-through, and have no screenshots yet.

## Known problems found but not fixed

Found by the documentation writer while reading the code. The first two can stop a new user:

1. A new cloud farm has no paddocks, and the cattle form requires a paddock, so a new user cannot add cattle until they draw a paddock. The dashboard empty state says the opposite order.
2. If email confirmation is switched on in Supabase, sign-up creates no session, the farm is never created, and the user sees "Awaiting Farm Access".
3. CSV export writes the paddock's internal id in "Current Paddock", not its name.
4. "Download Template" exists only on the first-run screen.
5. Sign-up accepts 6-character passwords; change and reset ask for 8.
6. Onboarding says the farm location can be changed later, but no screen does that.
7. The first history entry of every animal is typed Financial.
8. No way to remove a photo, or to edit or delete a history event.
9. Completing an "All Active" task writes nothing to any animal's history.
10. Cattle can only be moved one at a time.
11. A duplicate tag inside a CSV file is skipped without a note.
12. Deleting an animal has no confirmation; it relies on Undo for 8 seconds, and closing the tab in that window cancels the delete.
13. About 60 inline `display` toggles remain (UX-18 item 2).

## Decisions taken while the owner was away

- The build step and module split (CODE-01 to CODE-11) are deferred: a risky rewrite with little value to farmers right now. Offline work that depended on it can be done without a build step.
- "Paddock" is the word used in the app and docs ("camp" mentioned once). Not yet checked with a farmer.
- MIT licence in the owner's name.
- Demo farm is "Marula Creek Demo Farm", at an invented spot in the Free State.

## Next steps, in order

1. Owner: sign in on the live site and try the quick start. Report anything that fails.
2. Fix problems 1 and 2 above, then 3 to 5.
3. Offline use on a phone (brief 04): manifest and installability first, then a service worker for the app shell.
4. Docs: screenshot pipeline (DOC-02), publish as `/help/` (DOC-09; the in-app guide already links there, so the link is dead until this is done), update pages for the label changes from the last UI pass.
5. Data model (brief 03): photos to storage, stable animal ids, real date types.
6. Features (brief 07), after talking to farmers.
7. Website page (brief 10).

## Needs the owner

- Privacy notice and terms: fill in the placeholders (operator name and contact, hosting region, deletion reply time, minimum age, governing law) and have them reviewed before publishing.
- Supabase dashboard: switch on leaked-password protection; decide whether email confirmation stays on.
- Decide whether to scrub the real farm data from git history (needs a force push).
- Farmer interviews (FEAT-01), a real-phone test (OFF-10), the future of local-server mode (REPO-08), superadmin access rules (DATA-09).
- Install Docker Desktop if a full schema dump is wanted (TOOL-02).

## How the work was run

- Sub-agents on cheaper models did the work in parallel, each owning a fixed set of files; one writer at a time on `js/app.js`, `js/db.js`, `index.html` and `css/`.
- After each wave: `node --check`, a browser check in local mode (`PORT=4399 node server.js`, then `git checkout data/`), push to `main`, confirm production.
- Tracker: edit `docs/handoff/tracker/status.json`, run `node docs/handoff/tracker/build.js`, republish `index.html` to the artifact. Read the live artifact first if the owner may have edited it on the page.
