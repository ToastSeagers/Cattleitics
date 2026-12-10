# 07 — Features a small farmer needs

**Goal**
Close the gap between "a nicer spreadsheet" and a tool that helps a farmer make decisions: what an animal weighs, when it calves, when it can be sold after treatment, and which paddock needs a rest.

**Why it matters**
The app records who the animals are and where they stand. It does not yet record the things farmers actually act on. Without these there is little reason to open it every week.

**Current state**
- Record types: cattle (profile, pedigree by tag, pregnancy flag and due date, purchase and sale), free-text history events, tasks, paddocks with boundaries.
- Not present anywhere in the code: weights, calving events, treatments with withdrawal periods, grazing history per paddock, bulk actions, reminders, reports.
- Everything here is a proposal. None of it has been checked with a farmer yet.

## Tasks

### FEAT-01 Talk to two or three farmers first
- **What to change:** Owner task. Sit with the farmer the app was first built for and one or two others. Ask what they write down today, what they wish they knew, and watch them try the current app. Rank the features below from their answers and add anything missing. Also find out which records they are obliged to keep (animal identification, movement and sale paperwork, medicine records) so the app can produce them; this needs checking against current South African requirements, not assumed.
- **Files:** `docs/farmer-interviews.md` (new)
- **Done when:** The feature list below is re-ordered, with notes on who asked for what.
- **Size:** M
- **Suggested model:** none (owner). An agent can prepare the interview guide (haiku).
- **Depends on:** none

### FEAT-02 Bulk actions
- **What to change:** Select many animals in the herd list (or "everyone in this paddock") and apply one action: move to paddock, log an event, mark treated, change status. One history entry per animal.
- **Files:** herd list UI, storage layer
- **Done when:** Moving 30 animals takes one action and creates 30 move entries.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** DATA-05

### FEAT-03 Weights and growth
- **What to change:** A weight record (animal, date, kg, note). Show the latest weight on the card, a small chart on the profile, and average daily gain between weighings. Allow quick entry for a whole group on weighing day.
- **Files:** new table and migration, profile UI, CSV export
- **Done when:** Entering two weights shows the gain per day, and a group of 20 can be entered from one screen.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** DATA-02

### FEAT-04 Calving as an event
- **What to change:** "Record calving" on a pregnant cow: date, calf sex, calf tag (optional at first), ease, alive or stillborn. It creates the calf linked to dam and sire, clears the pregnancy flag, and logs history on both. Add a calving list sorted by due date, and compute the due date from a service date when one is given (gestation length should be a setting, not a constant buried in code).
- **Files:** profile UI, storage layer, dashboard
- **Done when:** One action turns a pregnant cow into a cow with a linked calf, and the dashboard's "due soon" list updates.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** DATA-02

### FEAT-05 Treatments and withdrawal periods
- **What to change:** A treatment record (animal or group, date, product, dose, batch, who gave it, withdrawal days for meat). Show "do not sell before <date>" on the animal and block or warn on marking it sold earlier. Product names and withdrawal days are entered by the farmer from the label; the app must not ship its own veterinary values.
- **Files:** new table and migration, profile UI, sale flow
- **Done when:** An animal treated today with a 28-day withdrawal shows the clear date and warns on sale before it.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** DATA-02

### FEAT-06 Grazing and rest
- **What to change:** Derive, from move history, how many days each paddock has been grazed and rested, and the current stocking (head per hectare). Show it on the paddock card and colour paddocks on the map by days rested.
- **Files:** paddock UI, map layer
- **Done when:** A paddock emptied 30 days ago shows "rested 30 days".
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** DATA-02, FEAT-02

### FEAT-07 Reminders
- **What to change:** Due and overdue tasks, calvings due within a set window and withdrawal dates ending should reach the farmer without opening the app. Start with a weekly email digest (a scheduled function). Treat WhatsApp or push as a later step; both have cost or setup the owner must agree to.
- **Files:** Supabase scheduled function, settings UI (opt in, day of week)
- **Done when:** An opted-in user receives a digest that matches the dashboard.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** TOOL-03

### FEAT-08 Reports and printouts
- **What to change:** A printable herd register, a calving summary for a season, sales and purchases for a date range, and a per-animal record sheet. Print-friendly HTML first; PDF only if asked for.
- **Files:** new reports view, print stylesheet
- **Done when:** Each report prints cleanly on A4 from a phone or laptop.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** FEAT-03, FEAT-04

### FEAT-09 Deaths, losses and reasons
- **What to change:** When status changes to Deceased, Sold or Missing, ask for date and reason and log it. Keep those animals out of head counts but in the pedigree.
- **Files:** cattle form, dashboard counts
- **Done when:** A deceased animal no longer counts in its paddock and still appears as a dam or sire.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none

### FEAT-10 Languages
- **What to change:** Move all interface text into a single strings file so the app can be translated. Add Afrikaans and isiXhosa only if FEAT-01 shows a need.
- **Files:** all UI modules
- **Done when:** No user-facing English string is hard-coded in a template.
- **Size:** L
- **Suggested model:** haiku for extraction once the pattern is set by sonnet
- **Depends on:** CODE module split in brief 05

## Out of scope
Accounting, payroll, crops, other livestock. Anything that gives veterinary advice.

## How to verify the whole brief
A farmer from FEAT-01 uses the app for a month and still opens it in week four.
