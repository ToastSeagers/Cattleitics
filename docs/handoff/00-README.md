# Cattleitics hand-off: start here

> **Start here:** [PROGRESS.md](PROGRESS.md) records what is done, what is untested and what comes next (last updated 5 December 2026).

This folder holds everything needed to pick up a piece of Cattleitics work without the history. It was written on 5 December 2026 after a full review of the code and the live database.

Each numbered file is a brief for one sub-project. Each brief lists tasks with an ID, what to change, the files, a "Done when" check, a size, a suggested model and what it depends on. Progress is tracked on the project tracker page (link at the bottom).

## What Cattleitics is

A free, open-source web app for small-scale cattle farmers in Southern Africa: herd records, pedigree, a paddock map, tasks, CSV import and export. Vanilla JavaScript with no build step, hosted on Vercel (`cattleitics.vercel.app`), data in Supabase (project ref `pgerylvrwlyhviptwtym`). Owner: Toast Seagers. GitHub: `ToastSeagers/Cattleitics`.

## Where things stand

- **Live database:** the security migration `supabase/migrations/20261205120000_security_fixes.sql` has been applied and verified.
- **Live website:** still the June 2026 code. It does not have the fixes below.
- **Branch `fix/security-and-data-loss`:** uncommitted fixes for HTML escaping, imports that merge instead of wiping, append-only history, task fields in cloud mode, and signup through the new `create_farm` function. Tested locally and against a fake Supabase client, not yet as a signed-in user against the real database.
- **Pushing to `main` deploys to production** through Vercel's GitHub integration.

## The briefs

| # | File | What it covers | Task IDs |
|---|---|---|---|
| 01 | `01-release-current-fixes.md` | Commit, test and deploy the fixes already written | REL |
| 02 | `02-tooling-supabase-vercel.md` | Supabase and Vercel by CLI, API or connector instead of a browser | TOOL |
| 03 | `03-data-model.md` | Photos to storage, real ids and dates, atomic writes, invites | DATA |
| 04 | `04-offline-first.md` | Installable app that works with no signal and syncs later | OFF |
| 05 | `05-code-structure-and-bugs.md` | Remaining bugs, then modules, a build step and tests | BUG, CODE |
| 06 | `06-ui-ux-mobile-accessibility.md` | Phone layout, feedback, accessibility, wording | UX |
| 07 | `07-farm-features.md` | Weights, calving, treatments, grazing, reminders, reports | FEAT |
| 08 | `08-user-documentation.md` | Thorough docs for farmers, including how to make the app useful | DOC |
| 09 | `09-repo-cleanup-and-local-mode.md` | Licence, real farm data in the repo, images, README, CI, `server.js` | REPO |
| 10 | `10-website-writeup.md` | The project page on seagers.co.za | WEB |

## Suggested order

1. **Now:** brief 01 (release). Nothing else should ship before it.
2. **Next, in parallel:** brief 02 (tooling), brief 09 (repo cleanup), the BUG tasks in brief 05, and the small UX tasks in brief 06. DOC-01 and FEAT-01 can start at any time.
3. **Then:** the CODE tasks in brief 05 (build step and modules) and brief 03 (data model). These two unlock most of what follows.
4. **Then:** brief 04 (offline). It is the biggest single improvement for farmers and depends on steps 2 and 3.
5. **After that:** brief 07 (features), guided by FEAT-01.
6. **Alongside from step 2 onward:** brief 08 (documentation). Pages for stable screens can be written early; screenshots wait for brief 06.
7. **After the release:** brief 10.

## Ground rules for any agent working here

1. **One task per session.** Read this file, then the one brief, then do the one task. Do not fix neighbouring things; write them up as new tasks instead.
2. **Branch per task**, named `task/<ID>-short-name`, cut from `main` (or from `fix/security-and-data-loss` until brief 01 is merged). Never commit to `main` directly.
3. **Ask Toast before:** pushing, merging, deploying, deleting anything, changing the live database, or changing who can see what. Tasks marked "Needs Toast" in the tracker need his decision or action.
4. **Database changes are migration files** in `supabase/migrations/`, reviewed in a pull request. Do not type SQL into the dashboard. Until brief 02 is done, a migration is applied only with Toast's go-ahead.
5. **No secrets in the repo.** The Supabase publishable key in `js/db.js` is public by design. A service-role key or access token must never be committed or sent to the browser.
6. **Escape everything.** Any user text placed into HTML goes through `esc()` (`js/app.js`) or `textContent`.
7. **Never destroy farm data to make a change easier.** No delete-all-then-reinsert. Imports merge by tag.
8. **Verify, then report.** Run the task's "Done when" check. In your report say exactly what you verified, what you did not, and anything you noticed but left alone. If a brief turns out to be wrong about the code, say so and correct the brief.
9. **Writing style** for anything a farmer reads: plain South African English, short sentences, no em-dashes, no veterinary, legal or financial advice.
10. **Update the tracker** when you start, finish or get blocked on a task: set the status and add a one-line note (branch or pull request link, or what is blocking).

## Choosing a model

Each task has a suggested model. Use it as a default, not a rule.

- **haiku:** mechanical and fully specified (rename, add a file from a template, collect strings, apply a list of small edits).
- **sonnet:** normal engineering with a clear acceptance check. Most tasks.
- **opus:** decisions with long-lived consequences (sync design, data migration design, privacy wording), or drafting that needs judgement.
- **owner:** Toast has to do or decide it himself.

## How to hand a task to an agent

Open the tracker, find a task marked "Ready to start", and press "Copy agent prompt". Paste that into a new session opened on this repo. The prompt points the agent at this file and at the task.

## Files in this folder

- `00-README.md` to `10-*.md`: this index and the briefs.
- `tracker/`: the source of the tracker page (`tasks.json`, `tracker.css`, `tracker.js`, `build.js`). Statuses live in the published page, not in `tasks.json`. If the task list changes, edit `tasks.json`, rebuild, and carry the statuses across before republishing.

## Tracker

https://claude.ai/artifact/LNe7i9k6bXAJigzGvc629G

The tracker is private to Toast unless he shares it. An agent without access to it should report its status change in its final message instead, and Toast (or the coordinating session) updates the page.

Three pairs of tasks describe the same work and are tracked once: DATA-04 is tracked as BUG-03, DATA-10 as BUG-11, and CODE-06 as UX-02.
