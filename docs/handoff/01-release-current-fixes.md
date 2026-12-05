# 01 — Release the security and data-loss fixes

**Goal**
Get the fixes that are sitting uncommitted on branch `fix/security-and-data-loss` reviewed, tested against the live database with a real sign-in, and deployed to cattleitics.vercel.app.

**Why it matters**
The database half of these fixes is already live (the migration was run on 5 December 2026), but the website still serves the June 2026 code. Until the new code is deployed, new users cannot create a farm at signup, imports still wipe the herd, and nothing is escaped.

**Current state**
- Branch `fix/security-and-data-loss` has uncommitted changes to `.gitignore`, `js/app.js`, `js/db.js` and a new `supabase/` folder. Nothing is pushed.
- `supabase/migrations/2026-12-05_security_fixes.sql` has been run on the live project (`pgerylvrwlyhviptwtym`) and verified at catalogue level and as an anonymous caller.
- Vercel is connected to the GitHub repo: every push to `main` creates a Production deployment (seen in the GitHub deployments list, created by `vercel[bot]`). Whether other branches get Preview deployments has not been checked.
- Tested so far: local-server mode in a browser, and the cloud code paths against an in-memory fake Supabase client. Not tested: anything as a signed-in user against the real database.

## Tasks

### REL-01 Review and commit the branch
- **What to change:** Read the full diff (`git diff` plus the new `supabase/` and `docs/` folders). Commit in two commits: (1) code fixes in `js/` and `.gitignore`, (2) `supabase/` and `docs/handoff/`. Do not squash away the SQL history files.
- **Files:** `js/app.js`, `js/db.js`, `.gitignore`, `supabase/**`, `docs/handoff/**`
- **Done when:** `git status` is clean on the branch and `node --check js/app.js js/db.js` passes.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none

### REL-02 Push and open a pull request
- **What to change:** Push the branch and open a PR against `main`. In the PR body list the six fixes and state plainly what was and was not tested. Check whether Vercel posts a Preview deployment URL on the PR.
- **Files:** none
- **Done when:** The PR exists and either has a Preview URL or a note that previews are not enabled.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** REL-01. Needs the owner's go-ahead to push.

### REL-03 Smoke test as a real user
- **What to change:** On the Preview URL (or on `localhost` served as static files, not through `server.js`, so the app runs in cloud mode), create a throwaway account and work through the checklist below. If the Preview domain is rejected by Supabase Auth, add it under Authentication → URL Configuration first.
  1. Sign up with a farm name. Expect to land on onboarding, not "Awaiting Farm Access".
  2. In the browser console run `await db.supabase.from('profiles').update({ global_role: 'superadmin' }).eq('id', db.user.id)`. Expect an error mentioning `global_role`.
  3. Add a cow with the name `<img src=x onerror=alert(1)>`. Expect the text to show literally and no alert.
  4. Add a history event, reload, add another. Expect both to be there once each.
  5. Export CSV, change one name in the file, import it. Expect "0 added, 1 updated" and the photo and history still present.
  6. Create a task targeted at one tag with a category, reload, tick it complete. Expect category and target to survive the reload and a Health entry on that cow.
  7. Sign up a second throwaway account, add it to the first farm from Data Settings → Farm Team Members. Expect both members to see each other's names, and the second account to see the herd.
  8. As the second account (role member) try `await db.supabase.rpc('find_user_by_email', { user_email: 'x@example.com' })`. Expect `null`.
- **Files:** none
- **Done when:** All eight checks pass, or each failure has an issue written up with the exact error.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** REL-02

### REL-04 Merge and confirm production
- **What to change:** Merge the PR. Wait for the Production deployment, then load cattleitics.vercel.app, sign in, and repeat checks 1, 3 and 5 from REL-03.
- **Files:** none
- **Done when:** The production site serves the new `js/app.js` (search the served file for `function esc(`) and the three checks pass.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** REL-03. Needs the owner's go-ahead to merge.

### REL-05 Remove test data
- **What to change:** Delete the throwaway farms and users created in REL-03 (Supabase dashboard → Authentication → Users; farms cascade from `farms`). List what will be deleted and get the owner's confirmation first.
- **Files:** none
- **Done when:** Only real users and farms remain.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** REL-04

## Out of scope
Any new fix. If the smoke test finds a bug, write it up as a new task in brief 05 unless it blocks the release.

## How to verify the whole brief
`main` contains the fixes, production serves them, and the eight smoke-test checks have a recorded pass.
