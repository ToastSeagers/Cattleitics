# 02 — Tooling: work on Supabase and Vercel without a browser

**Goal**
Give agents a scripted, reviewable way to change the database and deploy the site, so nobody has to drive the Supabase or Vercel dashboards through Chrome.

**Why it matters**
The December 2026 migration was pasted into the SQL editor by a browser-driving agent. That is slow, hard to review and leaves no record. Between June and December 2026 the database also drifted from the repo because SQL was run by hand and never committed.

**Current state**
- Deploys already need no browser: Vercel is linked to the GitHub repo and every push to `main` goes to production.
- Neither the Supabase CLI nor the Vercel CLI is installed on the owner's Windows machine. Node 24 and npm 11 are.
- Supabase project ref: `pgerylvrwlyhviptwtym`. The key in `js/db.js` is the publishable key and is safe to be public.
- `supabase/migrations/2026-12-05_security_fixes.sql` was applied by hand. Its filename does not follow the Supabase CLI's timestamp convention.
- `supabase/history/` holds the two June scripts. They do not fully match the live database (see `supabase/README.md`).
- The free-tier project was paused for inactivity before December 2026 and had to be restored by hand.

## The three options

| Option | Best for | Notes |
|---|---|---|
| **Supabase and Vercel connectors (MCP)** | An agent in Claude that needs to inspect or change things directly | Both exist in the Claude connector directory (`https://mcp.supabase.com/mcp`, `https://mcp.vercel.com/`). The owner connects them once. Check each connector's tool list before relying on a specific tool. |
| **Supabase CLI + Vercel CLI** | Repeatable work from a terminal and from CI | Migrations become files in git; the CLI applies them. This is the one to standardise on. |
| **REST APIs** (Supabase Management API, Vercel REST API) | Scripts and CI steps the CLIs do not cover | Both need a personal access token. Treat as a fallback. |

Recommendation: CLI for anything that changes the database, git push for deploys, connectors for looking things up.

Agents: these tools change quickly. Read the current Supabase CLI and Vercel CLI docs before running a command you have not run in this repo before, and do not trust flag names from memory.

## Tasks

### TOOL-01 Install and link the Supabase CLI
- **What to change:** Install the Supabase CLI on Windows (Scoop is the documented route; `npx supabase` also works without installing). Run `supabase login`, then `supabase init` in the repo if `supabase/config.toml` does not exist, then `supabase link --project-ref pgerylvrwlyhviptwtym`. Document the exact commands that worked in `supabase/README.md`.
- **Files:** `supabase/config.toml` (new), `supabase/README.md`
- **Done when:** `supabase migration list` runs and shows the linked project.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none. The owner must do the login step (it opens a browser).

### TOOL-02 Capture the live schema as the baseline
- **What to change:** Dump the live `public` schema to `supabase/schema.sql` (`supabase db dump`; it may need Docker Desktop, so check the docs, and fall back to running `supabase/audit.sql` plus `pg_dump` if Docker is not available). Commit it. Then turn it into a single baseline migration so a fresh project can be built from the repo.
- **Files:** `supabase/schema.sql`, `supabase/migrations/`
- **Done when:** A fresh local or scratch Supabase project built from the migrations has the same tables, policies, functions, triggers and views as production (compare with `supabase/audit.sql` output).
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** TOOL-01

### TOOL-03 Bring the December migration under CLI control
- **What to change:** Rename `2026-12-05_security_fixes.sql` to the CLI's `<timestamp>_name.sql` form and mark it as already applied on the remote (the CLI has a migration repair command for this). Move `supabase/history/` content into the baseline or mark it clearly as reference only.
- **Files:** `supabase/migrations/*`, `supabase/README.md`
- **Done when:** `supabase migration list` shows local and remote in step, with nothing pending.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** TOOL-02

### TOOL-04 Write the "how to change the database" rule
- **What to change:** Add a short section to `supabase/README.md` and to the repo's agent instructions: every schema or policy change is a new migration file, reviewed in a PR, applied with the CLI, never typed into the SQL editor. Include how to test a migration locally first.
- **Files:** `supabase/README.md`, `AGENTS.md` (new, see brief 09)
- **Done when:** A new agent can add a column by following the document alone.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** TOOL-03

### TOOL-05 Vercel: confirm previews and add the CLI
- **What to change:** Confirm that pushing a non-main branch creates a Preview deployment (check the PR from brief 01). Install the Vercel CLI (`npm i -g vercel`), run `vercel link`, and add a minimal `vercel.json` only if it is needed (for example security headers and cache rules for a static site). Add the Preview domain pattern to Supabase Auth redirect URLs if sign-in fails on previews.
- **Files:** `vercel.json` (maybe), `README.md`
- **Done when:** A branch push produces a working preview where sign-in works, and `vercel ls` lists deployments.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** REL-02

### TOOL-06 Add security headers
- **What to change:** Serve `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options` (or `frame-ancestors`) and a Content-Security-Policy that allows only the hosts the app really uses (Supabase project URL, the map tile hosts, and the CDNs until brief 04 removes them). Start the CSP in report-only mode.
- **Files:** `vercel.json`
- **Done when:** Response headers show on the preview, and the app works with the CSP enforced (no console violations during the REL-03 checklist).
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** TOOL-05

### TOOL-07 Stop the project pausing
- **What to change:** Free-tier Supabase projects pause after a period with no activity. Either move to a paid plan (owner's decision) or add a scheduled GitHub Actions workflow that makes one cheap authenticated read against the project a few times a week. Record the choice.
- **Files:** `.github/workflows/keepalive.yml` (if chosen)
- **Done when:** The owner has chosen, and if the workflow was chosen it has run green at least once.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### TOOL-08 Connect the Supabase and Vercel connectors
- **What to change:** Owner connects both connectors in Claude. An agent then lists the tools each exposes and writes two or three lines in `supabase/README.md` on what they are good for in this project (for example reading logs, running the security advisor, listing deployments).
- **Files:** `supabase/README.md`
- **Done when:** An agent can list the project's tables and the latest deployment without a browser.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none. Owner action.

### TOOL-09 Secrets hygiene
- **What to change:** Add `.env*` to `.gitignore`. Confirm no service-role key or access token is anywhere in the repo or its history (`git log -p -S service_role`). Document that the service-role key must never reach the browser, and where CI secrets live.
- **Files:** `.gitignore`, `supabase/README.md`
- **Done when:** The search is clean and the rule is written down.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

## Out of scope
Changing the schema itself (brief 03). Build tooling for the front end (brief 05).

## How to verify the whole brief
An agent with terminal access only can: add a migration, apply it, see it listed as applied, push a branch, get a preview URL, and read the deployment status.
