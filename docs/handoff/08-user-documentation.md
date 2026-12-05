# 08 — User documentation

**Goal**
Thorough, plain-language documentation that takes a farmer from "what is this" to using Cattleitics every week, and shows how to get real value out of it, not only which button does what.

**Why it matters**
The only help today is the README rendered inside the app. It describes features, some of them wrongly (offline use), and says nothing about how to run a herd with the tool. Good documentation is also the cheapest support channel a one-person project can have.

**Current state**
- `README.md` doubles as the in-app manual: `loadAndRenderReadme()` and `parseMarkdownToHTML()` in `js/app.js` fetch and render it. It mixes farmer instructions with developer setup.
- No screenshots, no quick start, no CSV column reference beyond the template file, no explanation of roles, no privacy notice, no terms.
- The audience is not technical. Many will read on a phone. English may be a second language.

## Principles for whoever writes this

- Write for a farmer, not a developer. Short sentences, second person, South African English, no em-dashes.
- Task first: every page answers "how do I ...". Reference material comes after.
- Show the screen: one screenshot per step where the screen is not obvious, taken on a phone-sized viewport with the demo herd.
- Say why: each record type gets a line on what it is good for later (for example, "log every move so the app can tell you how long a camp has rested").
- Never give veterinary, legal or financial advice. Vaccination schedules and withdrawal periods are examples to adapt with the farmer's own vet, and the text must say so.
- A page is only true for the version it was written against. Docs change in the same pull request as the feature.

## Proposed structure

```
docs/user/
  index.md                  What Cattleitics is, who it is for, what it costs (nothing)
  quick-start.md            Ten minutes: sign up, add your farm, add five cattle, draw one camp
  install-on-your-phone.md  Add to home screen (after brief 04)
  your-herd/
    add-and-edit-cattle.md
    photos.md
    pedigree.md
    pregnancy-and-calving.md
    buying-and-selling.md
    history-and-events.md
  your-farm/
    draw-paddocks.md
    move-cattle.md
    reading-the-map.md
  tasks/
    plan-vaccinations-and-dipping.md
    the-task-board.md
  import-export/
    move-from-a-spreadsheet.md   With the CSV column reference
    backups.md
  team/
    add-people.md                Roles: owner, admin, member, and what each can do
  making-it-useful/
    a-weekly-routine.md          Fifteen minutes on a Sunday
    through-the-farming-year.md  Calving, weaning, sales, winter: what to record and when
    what-the-dashboard-tells-you.md
    five-questions-your-records-can-answer.md
  help/
    troubleshooting.md
    faq.md
    glossary.md                  Heifer, steer, camp/paddock, sourveld, and app terms
  about/
    your-data-and-privacy.md
    terms.md
```

## Tasks

### DOC-01 Style guide and page template
- **What to change:** Write `docs/user/_style.md`: voice, word list (choose "camp" or "paddock" and stick to it, after asking a farmer), screenshot rules, page template (what you will do, before you start, steps, what happens next, common problems).
- **Files:** `docs/user/_style.md`
- **Done when:** A second writer can produce a matching page from it.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none

### DOC-02 Screenshot pipeline
- **What to change:** A script that loads the app with the demo herd at a phone viewport, walks each screen and saves named screenshots into `docs/user/img/`. Re-runnable so screenshots can be refreshed after UI changes.
- **Files:** `scripts/screenshots.*`, `docs/user/img/`
- **Done when:** One command regenerates every screenshot used in the docs.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** REPO task for generic demo data (brief 09); best after brief 06 so screens are stable

### DOC-03 Quick start
- **What to change:** Write `index.md` and `quick-start.md`. Test them by following the steps exactly on a fresh account.
- **Files:** `docs/user/index.md`, `docs/user/quick-start.md`
- **Done when:** Someone who has never seen the app completes the quick start in ten minutes without help.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** REL-04, DOC-01

### DOC-04 Feature how-to pages
- **What to change:** Write every page under `your-herd/`, `your-farm/`, `tasks/` and `team/`. Verify each step against the running app; do not write from the code alone. One writer can take one folder each in parallel.
- **Files:** `docs/user/your-herd/*`, `your-farm/*`, `tasks/*`, `team/*`
- **Done when:** Every button and field a farmer can reach is covered by a page, and each page has been followed start to finish.
- **Size:** L
- **Suggested model:** sonnet (haiku for a consistency pass afterwards)
- **Depends on:** DOC-01, DOC-02

### DOC-05 Moving from a spreadsheet
- **What to change:** Write the CSV guide: the template, a table of every column (name, what goes in it, allowed values, example), how matching by tag works, what an import keeps and changes, how to fix the common errors, and how to open the export in Excel without mangling dates and tags.
- **Files:** `docs/user/import-export/*`
- **Done when:** A real farm spreadsheet (ask the owner for one) is imported by following the page only.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** CSV bug fixes in brief 05

### DOC-06 "Making it useful" guides
- **What to change:** Write the four pages under `making-it-useful/`. These need a farmer's input (see FEAT-01); draft from the interviews and have a farmer read them. Mark every schedule as an example.
- **Files:** `docs/user/making-it-useful/*`
- **Done when:** A farmer has read them and says they would change what they record.
- **Size:** L
- **Suggested model:** opus to draft, owner and a farmer to review
- **Depends on:** FEAT-01

### DOC-07 Troubleshooting, FAQ, glossary
- **What to change:** Collect every error message the app can show (search `js/` for the strings) and write what each means and what to do. Add the FAQ and glossary.
- **Files:** `docs/user/help/*`
- **Done when:** Every user-visible error string in the code appears in troubleshooting.
- **Size:** M
- **Suggested model:** haiku to collect, sonnet to write
- **Depends on:** UX tasks in brief 06 that reword errors

### DOC-08 Privacy notice and terms
- **What to change:** Draft a plain-language privacy notice (what is stored, where, who can see it including the operator, how to export and delete) and simple terms (free, no warranty, not veterinary advice). South African data-protection law applies; the owner should have the drafts checked by someone qualified before publishing. Link both from the sign-up screen.
- **Files:** `docs/user/about/*`, `index.html` (sign-up box)
- **Done when:** The owner has approved the text and it is linked at sign-up.
- **Size:** M
- **Suggested model:** opus to draft; owner sign-off required
- **Depends on:** DATA-09

### DOC-09 Publish the docs and wire them into the app
- **What to change:** Serve the docs as a small static site under `/help/` on the same domain (a light generator is enough), searchable, readable on a phone, printable. Replace the README-rendering manual in the app with links into it, and add a "?" link on each screen to the matching page. Split `README.md` so it is for developers only.
- **Files:** docs build config, `index.html`, `js/app.js` (`loadAndRenderReadme`, `parseMarkdownToHTML`), `README.md`
- **Done when:** `/help/` is live, each app screen links to its page, and the in-app markdown renderer is gone.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** DOC-03, build step in brief 05

### DOC-10 Printable one-pager
- **What to change:** A single A4 "Cattleitics in the bakkie" sheet: the five things to record and how, for people who will not read a website.
- **Files:** `docs/user/one-pager.md` and a print stylesheet
- **Done when:** It prints on one page and a farmer can follow it.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** DOC-06

## Out of scope
Developer documentation (briefs 02, 05 and 09 cover the README and agent instructions). Video tutorials, until the screens stop changing.

## How to verify the whole brief
Give the docs link and nothing else to someone who has never seen the app. They sign up, import a spreadsheet, draw a camp, move cattle and plan a vaccination without asking a question.
