# Cattleitics user docs: style guide and page template

Read this before writing or editing any page in `docs/user/`. Follow it so every page feels like it came from one writer. Task DOC-01 in `docs/handoff/08-user-documentation.md`.

## 1. Voice and reading level

- Write for a farmer, not a developer. The reader is often on a phone, in a bakkie or at the kraal, and English may be their second language.
- Aim for a reading age of about 12 (Grade 7). Sentences of 20 words or fewer. One idea per sentence.
- Talk to "you". Use active verbs: "Tap **Save Cattle**", not "The record should be saved".
- Be warm and direct. No jargon, no jokes that need local slang to land, no marketing words ("powerful", "seamless").
- Say why. Every record type gets one line on what it is good for later.
- Explain a technical word the first time you use it, or leave it out.
- Task first: each page answers "How do I ...". Reference tables come after the steps.

## 2. Language rules

- South African English: colour, organise, neighbour, programme (a course), program (software), litre, hectare (ha), kilogram (kg).
- Dates as 5 December 2026. Money as R1 250 (a space for thousands, no comma). Units after a space: 450 kg, 12 ha.
- **No em-dashes.** Use a comma or a full stop. Avoid en-dashes for asides too.
- Avoid Latin and abbreviations such as "e.g.", "i.e.", "etc." Write "for example" and "and so on".
- Use plain straight quotes. Do not use emoji in page text.

## 3. Word list

Use one term for each idea. Match the label on screen. If the app label and the everyday word differ, write the app label in **bold** when telling the farmer what to tap, and use the everyday word in running text.

| Concept | Use | Do not use | Note |
|---|---|---|---|
| A fenced grazing area | **paddock** | field, kamp, enclosure, pasture | Say "camp" once per page at most, as "(some farmers say camp)". The app never says "camp". |
| Same, on the app buttons | **Paddock** | Pasture | The app now says paddock everywhere: **Add Paddock**, **Edit Paddock**, **Delete Paddock**, **Save Paddock**, **Move to Paddock**, **Confirm Move**. Fields read **Paddock Name**, **Paddock Size (Hectares)** and **Current Paddock**. Quote exactly what is on screen. |
| One animal | **cattle record** or "animal" | cow (for all animals), head | Say cow, bull, heifer, steer, calf only for the real thing. |
| The whole group | **herd** | stock, mob | The sidebar item is **Cattle Herd**. |
| Ear tag / brand number | **tag number** in running text | ID | The form field is labelled **Tag ID**. Use that label when telling the farmer what to type. |
| Sidebar screens | **Dashboard**, **Cattle Herd**, **Paddock Map**, **Task Board**, **Data Settings**, **App Guide** | menu, tab (for these) | Capitalise exactly as shown. On a phone the bar at the bottom reads **Herd**, **Map** and **Tasks** for the middle three, and **More** opens **Reports**, **Data Settings**, **App Guide**, **Updates** and **Sign Out**. |
| Tabs on a cattle profile | **Cattle Bio & History**, **Pedigree Links**, **Veterinary & Event Log** | section | Call them "tabs". |
| A saved health or life entry | **event** | note, log entry | On a profile, tap **Log Vet/Event** (or **Add Event** on the **Veterinary & Event Log** tab). Save with **Log Event**. |
| Moving cattle between paddocks | **move** | transfer, rotate | Button: **Confirm Move**. |
| Jobs to do | **task** | reminder, to-do | Screen: **Task Board**. Button: **Add New Task**. Save with **Save Task**. |
| Spreadsheet file | **Excel file** | export sheet | Say "an Excel file (`.xlsx`)" the first time. A CSV file is also accepted. |
| The people on a farm | **team**, **member** | user, staff | Roles: owner, admin, member. |
| Someone's login | **account** | profile (that means the cattle profile) | |
| Press on a phone | **tap** | click | Use "click" only on pages written for a computer. |
| Press a key or choose from a list | **choose**, **select** | pick | |

New terms: add a row here in the same pull request that first uses them. Check the label in `index.html` first.

## 4. How to write steps

- Numbered list. One action per step. Start with a verb.
- Write the exact on-screen label in **bold**: Tap **Add Paddock**. Do not paraphrase labels or change the capitals.
- Put a field name in **bold** and what to type in `code font`: In **Paddock Size (Hectares)**, type `10`.
- Say where to look if it is not obvious: "In the sidebar, tap **Paddock Map**."
- Mention what the farmer should see after a tricky step: "The paddock appears on the map."
- No more than 8 steps per list. Split longer jobs into two pages or two lists with a short heading each.
- Put warnings before the step they concern, in a line starting `**Careful:**`.
- Verify every step against the running app on the current version. Never write from the code alone.

## 5. Screenshot rules

- Phone viewport, **390 px wide** (390 x 844). Same zoom and theme every time.
- **Demo herd only.** Never show a real farm, real tag numbers, real names, emails or locations.
- File name: `docs/user/img/<page>-<step>.png`, lower case, hyphens. Example: `draw-paddocks-03.png` is step 3 of `draw-paddocks.md`. Use `-overview` for a whole-screen shot.
- Link with a path relative to the page, for example `![...](../img/draw-paddocks-03.png)`.
- One screenshot per step only where the screen is not obvious. Show one thing clearly: the form, card or screen the step is about. The pictures are made by `npm run screenshots` (phone size, sample farm), not by hand.
- Alt text: describe what the farmer should notice, in one sentence, naming the button. Example: `The Add Paddock form with the name and size filled in. The Draw Boundaries button is below.`
- Never put information only in a screenshot. The step text must stand alone.
- Refresh screenshots whenever the screen changes (see DOC-02).

## 6. Page template

Copy this skeleton. Keep the headings and their order. Delete a section only if it truly does not apply, except **Steps** and **Related pages**.

```markdown
# <Task as a short verb phrase, for example "Draw a paddock">

## What you will do
One or two sentences. Say what the farmer ends up with and why it is useful later.

## Before you start
- What must already exist (an account, a farm, at least one cattle record).
- How long it takes, for example "About 5 minutes".

## Steps
1. In the sidebar, tap **<Screen name>**.
2. Tap **<Button label>**.
   ![<alt text>](../img/<page>-02.png)
3. In **<Field label>**, type `<example>`.
4. Tap **<Save button label>**.

## What happens next
What the farmer sees afterwards, and where the data shows up (Dashboard, map, profile).

## Common problems
- **<What the farmer sees or says>.** What it means and what to do.

## Related pages
- [<Page title>](<relative-link>.md)
```

Every page also opens with a front line giving the version it was written against: `_Written for Cattleitics version X.Y._` (just under the title).

## 7. Disclaimers (veterinary, legal, financial)

Never give veterinary, legal or financial advice. Schedules, doses, withdrawal periods and prices in the docs are examples only. Add this box on any page that touches them, in these words:

> **Example only.** The dates, products and amounts on this page are examples to show how Cattleitics works. They are not advice. Ask your own vet for vaccination, dosing and withdrawal-period advice for your herd. For tax, contracts, brand registration or movement permits, ask a qualified adviser or the relevant authority.

Rules:
- Put the box before the steps that use the example, not at the bottom.
- Do not say what a farmer "should" give, sell or declare. Say what the app can record.
- Use fake product names ("Example vaccine") in screenshots.
- Privacy and terms pages (about/) are drafted separately and need owner sign-off.

## 8. Worked example

Below is a short page in the finished style (about 15 lines).

```markdown
# Draw a paddock
_Written for Cattleitics version 1.0._

## What you will do
Add a paddock to the map and draw its fence line. The app can then show which cattle graze where.

## Before you start
- You have signed in and set up your farm.
- About 5 minutes. A phone is fine.

## Steps
1. In the sidebar, tap **Paddock Map**.
2. Tap **Add Paddock**.
3. In **Paddock Name**, type `Ridge Paddock`.
4. In **Paddock Size (Hectares)**, type `10`.
5. Tap **Draw Boundaries**, then tap each corner of the paddock on the map.
6. Tap **Save Paddock**.

## What happens next
The paddock appears on the map. Open it to see the cattle grazing there.

## Common problems
- **The map will not zoom.** Pinch with two fingers, or tap the plus button.

## Related pages
- [Move cattle](move-cattle.md)
```
