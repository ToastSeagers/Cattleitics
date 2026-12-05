# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through GitHub's private vulnerability reporting on the Security tab of this repository (https://github.com/ToastSeagers/Cattleitics/security). Include what you found, the steps to reproduce it and the file or URL involved.

You will get an acknowledgement as soon as the maintainer sees the report. Please give the maintainer a reasonable time to fix the problem before you share details publicly.

## What is in scope

- The hosted web app at https://cattleitics.vercel.app and the code in this repository.
- The database access rules and functions in `supabase/`.
- The local server in `server.js`. It is meant for personal use on your own computer, on localhost only. Do not run it on a shared network or expose it to the internet.

## What is not in scope

- Problems in third-party services (Supabase, Vercel, GitHub, CDN providers). Report those to the provider.
- Anything that needs access to someone else's farm account that you do not own.

## Keys and secrets

The Supabase publishable key in `js/db.js` is public by design. A service-role key or access token must never be committed to this repository or sent to the browser. If you find one, report it as above.
