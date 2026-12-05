# Contributing to Cattleitics

Thanks for helping out. Cattleitics is a plain JavaScript web app with no build step, so there is very little to install.

## Running it locally

You need Node.js 18 or later.

1. Clone the repository.
2. Run `npm start` in the project folder.
3. Open http://localhost:3000 in your browser.

Press Ctrl+C in the terminal to stop the server.

## Checks to run before a pull request

These are the same checks the CI workflow runs (`.github/workflows/ci.yml`):

```
node --check server.js
node --check js/app.js
node --check js/db.js
node --check js/mockData.js
```

Also make sure every `.json` file in `data/` still parses.

## Where the data lives

Local mode reads and writes files in `data/` (`cattle.json`, `cattle.csv`, `tasks.json`, `settings.json`, `paddocks.json`). Running the app in local mode changes these files.

## What not to include in a pull request

- Real farm records, herd data, supplier names, purchase prices or GPS coordinates.
- Real animal photos. Use generic or made-up images instead.
- Passwords, API keys, access tokens or `.env` files. The service-role key for Supabase must never be committed or sent to the browser. Only the publishable key belongs in the code.

## Making a change

- Keep each pull request to one task or one fix.
- Use plain, clear wording in anything a farmer will read.
- Escape any user text that goes into HTML (`esc()` in `js/app.js`, or `textContent`).
- Do not delete farm data to make a change easier. Imports should merge, not replace.
- Database changes are migration files in `supabase/migrations/`, not SQL typed into the dashboard.

## Reporting security problems

Please do not open a public issue for a security problem. See [SECURITY.md](SECURITY.md).
