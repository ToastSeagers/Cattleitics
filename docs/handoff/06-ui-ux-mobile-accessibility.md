# 06 — UI, mobile and accessibility

**Goal**
Make Cattleitics usable by a hobby farmer on a mid-range Android phone, outdoors, on patchy signal: a navigation bar that works on a small screen, forms that bring up the right keyboard, no accidental data loss from a stray tap, visible feedback while saving, and wording that fits any Southern African farm rather than the original single farm. Also bring the markup up to basic accessibility and hygiene standards (labels, focus, modal keyboard use, pinned CDN scripts, favicon and meta tags).

**Why it matters**
The target user works one-handed in sunlight with a thumb, often with one bar of signal. Today the phone layout is a squeezed desktop layout, every message is a blocking `alert()`, and there is no sign that a save or load is in progress, so people tap twice or assume it failed. A tap on the dark backdrop also closes a half-filled form without warning, which loses a record typed in the field.

**Current state**
- Head tags: viewport meta exists (`index.html:5`) but there is no favicon, web manifest, `theme-color`, meta description or apple-touch-icon in `<head>` (`index.html:3-18`). Title is generic (`:6`). `<html lang="en">` (`:2`); `en-ZA` would be more accurate.
- Breakpoints in `css/styles.css`: 1024px (`:368`, `:1658`), 768px (`:846`, `:1332`), 600px (`:411`, `:1038`, `:1054`). There is no `prefers-reduced-motion`, no `:focus-visible`, no `hover: none` handling.
- Mobile navigation: at 768px and below the sidebar stays `position: fixed` (`styles.css:90-100`) but shrinks to a 60px icon rail with labels hidden (`:1332-1362`, labels hidden at `:1338`). Icons have no `aria-label`. Eight items share a 100vh column with no scroll, so the bottom items can fall off a short landscape phone. `.main-content` keeps `margin-left: 60px` (`:1359`), which costs 60px of a 360px screen. Nav items are `<li>` with the click handler on the `<li>` and an `<a href="#">` inside (`index.html:187-210`, `js/app.js:896-899`), so the URL gets a `#` and the Android Back button misbehaves. The `<nav>` at `index.html:186` holds `<li>` without a `<ul>` (invalid markup).
- "Shutdown Server" is in the sidebar with inline red styling (`index.html:208-210`) and is hidden only after JS runs in cloud mode (`app.js:224-226`), so it flashes on first paint.
- Stat strip: 4 tall cards (`index.html:236-269`, `styles.css:276-280`) are shown above every view and stack into one column on a phone, pushing content roughly 600px down.
- `.btn-sm` is used in many places (`index.html:142`, `:381`, `:406-409`, `:671`) but has no CSS rule, so small buttons are not small. Touch targets: `.btn` is about 40px high (`styles.css:216-228`), `.modal-close-btn` 36px (`:809-825`), `.task-checkbox` 20x20px (`:522-532`), `.indicator-badge` 28px (`:715-726`), paddock mini thumbs 24px and clickable (`:1417-1425`, `app.js:1002`, `:1371`), the team-member remove button is tiny (`app.js:824`). `.form-control`, `.search-input` and `.select-filter` are under 16px (`:1066-1075`, `:573-599`).
- Modals: `.modal-card` uses `max-height: 90vh` (`styles.css:798`), wrong on mobile browsers where the address bar changes the viewport. Clicking the backdrop closes any modal, including a half-filled Add Cattle form, with no warning (`app.js:1965-1972`). No Escape handler, no focus move on open, no focus trap, and no `role="dialog"`, `aria-modal` or `aria-labelledby` on any of the 6 modals (`index.html:557`, `:689`, `:852`, `:897`, `:955`, `:990`). The icon-only close buttons have no accessible name (`:559`, `:693`, `:856`, `:901`, `:959`, `:994`). Form footers scroll away with the content (`styles.css:1082-1089`), so Save can be off-screen.
- Profile modal on a phone: three long tab labels in a non-wrapping row (`styles.css:924-929`, `index.html:613-617`); bio and finance grids use inline `grid-template-columns: 1fr 1fr` that never collapse (`index.html:622`, `:641`); sidebar padding is 2rem (`styles.css:852-859`); pedigree parents row has a `3rem` gap (`:1195-1201`).
- Map: `#farm-gis-map` has an inline `height: 520px` (`index.html:365`), so on a phone it fills the screen and one-finger scroll is trapped by map pan. The drawing banner is a centred pill with no max-width (`styles.css:1603-1619`) and overflows narrow screens. Basemaps are OpenStreetMap and ArcGIS imagery (`app.js:329`, `:1272`), heavy on poor data, with no loading or failure message.
- Forms: there is no `autocomplete`, `inputmode`, `enterkeyhint` or `capture` attribute anywhere in `index.html`. Price fields are `type="number"` without `inputmode` or `min` (`:796`, `:812`). Paddock size is free text with placeholder "10ha" (`:1007`). Login and signup password and email fields lack `autocomplete` (`:36`, `:40`, `:74-91`). Tag ID is uppercased in JS (`app.js:1600`) with no `autocapitalize`. Date of Birth is `required` (`index.html:748`) although calves and bought-in animals often have no known date. The "Cattle Portrait" and "Pasture Boundaries" labels have no `for` (`:701`, `:1033`). The search box is `type="text"` (`:315`).
- Click targets that are not buttons: stat cards are clickable `div`s (`index.html:237`, `:253`, `:261`); cattle cards (`app.js:1187-1188`), paddock cells, pedigree nodes, paddock pills and task checkboxes (`app.js:1052`, `:1492`) are `div`s. None are focusable or announced.
- Contrast (computed, dark theme): `--text-muted` #8fa89b on #0c110d is about 7:1 (fine). `--danger` #d90429 text on the dark background is about 3.8:1 and is used for small error text (`styles.css:1784-1793`, `index.html:209`, `:382`, `:604`). Micro text at 0.6-0.7rem (`styles.css:757-761`, `:902-907`, `:1136-1139`, `:1188-1193`) is too small outdoors. Header and logo use `-webkit-text-fill-color: transparent` gradients (`:124-130`, `:197-202`), which disappear in forced-colours mode. Task state is shown by border colour alone (`:488-499`). The pregnant badge pulses forever (`:728-739`) with no reduced-motion override.
- Focus: inputs set `outline: none` and only change a 1px border to gold (`styles.css:584-588`, `:601-604`, `:1077-1080`); buttons, nav links, tabs and cards have no visible focus style.
- Headings and landmarks: three `<h1>` elements exist in the DOM (`index.html:26`, `:108`, `:175`); the page title is an `<h2>` (`:225`); there is no skip link and `<main>` has no id.
- Images: card images use the cow name as alt, which is empty for unnamed cattle (`app.js:1191`); the profile image has a static `alt="Cattle Photo"` (`index.html:566`). No image has `width`/`height`, so the grid jumps as photos load. `assets/images/` is 20 MB of full-size PNG and JPG (31 files) served as 180px card images. The missing-photo fallback is `nguni_cow.png` for every breed.
- `alert()`/`confirm()` in `js/app.js`: 26 `alert()` and 8 `confirm()` calls (34 total).
  - Success or info messages that block (9): `:672`, `:1662`, `:1887`, `:2115`, `:2531`, `:2546`, `:2573`, `:2687`, `:2753`.
  - Validation or "blocked" messages (8): duplicate tag `:1605`, duplicate pasture `:1868`, pasture still has cattle `:2097`, nothing to export `:2585`, `:2638`, empty CSV `:2703`, no valid rows `:2755`, polygon needs 3 points `:3049`.
  - Failures (9): DB init `:66`, remove member `:850`, image processing `:1783`, shutdown `:2151`, `:2155`, save farm name `:2533`, invalid JSON `:2689`, parse errors `:2693`, `:2759`.
  - `confirm()` on destructive or switching actions (8): switch farm `:665`, remove member `:845`, delete task `:1524`, delete cattle `:2038`, delete pasture `:2102`, shutdown `:2134`, wipe database `:2540`, load demo data `:2552`.
- No saving or busy states: submit buttons are never disabled during an `await`, so a double tap can save twice; the only spinner is the guide (`app.js:3129-3134`); there is no offline chip beyond the sidebar badge text (`index.html:215`, `app.js:220`). No undo for deleting cattle, tasks or pastures, or for task completion.
- Empty states exist for the cattle grid (`app.js:1180-1182`) and paddock list (`:1080`, `:1444`); the dashboard tasks, full task list, timeline and team list have none or plain text. A new local-mode user lands on a dashboard of zeros.
- Auth and onboarding: the signup farm-name hint is a long sentence about "joining an existing farm" with no invite flow (`index.html:79`); password hint "Min 6 characters" (`:87`) with no show-password toggle; "Create one free" (`:48`) implies a paid tier; auth error `div`s lack `role="alert"` (`:42`, `:60`, `:93`). Onboarding asks the farmer to click on a map to place a pin (`:129-130`) with no "use my location" button, and the file input is hidden behind a clickable `div` (`:146-150`). The sign-out button is injected from JS with an inline `onclick` (`app.js:259`, `:537`).
- Leftover or jargon wording: "OriginalFarm" in `css/styles.css:2`, `js/app.js:2`, `:874` (local default farm name "OriginalFarm Farm"), `js/mockData.js:2` plus demo suppliers, `package.json` name and description, and `OriginalFarm_Cattleitics.bat`. Logo letters are "GT" in the sidebar (`index.html:173`) but "CT" on auth screens (`:25`, `:107`). `GT002`/`GT009` placeholders and "Toast Seagers" as performer placeholder (`index.html:885`) and in every mock event. "Telemetries" in the map popup (`app.js:1309`) and "agricultural telemetry & herd metrics" (`app.js:918`, `index.html:226`). Jargon: "Herd Valuation" (`:247`), "Logistics Movement Drawer" (`:954`), "Move Pasture Allocation" (`:958`), "Status Priority" (`:939`), "Grass / Veld Soil Type" (`:1011`), "Landscape Category (Icon style)" (`:1022`), "Register Name" (`:626`, `:721`), "Acquired Supplier" (`:800`), "Buyer / Sale Vendor" (`:816`), "Emergency Actions", "Wipe Database" and "Load Mock Data" (`:502-507`). "Pasture" and "paddock" are used interchangeably.
- Breed list is hardcoded to Nguni, Bonsmara, Brahman (filter, `index.html:318-323`) and those plus Crossbreed (form, `:728-731`); Afrikaner, Drakensberger, Simmentaler, Angus, Hereford and others are missing.
- Third-party scripts: Font Awesome 6.4.0 CSS from cdnjs has no `integrity`/`crossorigin` (`index.html:8`); `@supabase/supabase-js@2` from jsDelivr is a floating major version with no `integrity`, loaded render-blocking in `<head>` (`:11`); Leaflet 1.9.4 is pinned with SRI (`:14-15`, good); Google Fonts is loaded with a CSS `@import` (`styles.css:7`), which is render-blocking. A first visit with no signal gives an unstyled, icon-less app. App scripts have no `defer` (`index.html:1055-1057`).
- Markup and CSS hygiene: 151 inline `style="..."` attributes in `index.html`; inline `onclick` in `index.html` (`:279`, `:300`) and 7 in `js/app.js` (`:259`, `:610`, `:637`, `:824`, `:1002`, `:1317`, `:1371`). `.btn-danger` is overridden inline to look like an outline button (`index.html:382`, `:604`). `animation: fadeIn var(--transition-speed)` uses an undefined variable (`styles.css:347`), so the view fade does not run. `.text-muted` is used (`index.html:625-650`) but not defined. 24 `!important` rules, all Leaflet overrides. Large `backdrop-filter` blurs on cards and overlays (`styles.css:43`, `:284`, `:615`, `:772`) are costly on low-end Android.
- In-app user manual (`index.html:513-524`, `app.js:3125-3172`): it fetches the developer `README.md` (`app.js:3137`), so farmers see "Running Locally (Advanced / Developers)", Node.js, `OriginalFarm_Cattleitics.bat`, `npm start`, the "Shutdown Server" button, a technical storage-mode table, and a hardcoded `cattle.seagers.co.za` URL. The hand-written fallback lists CSV columns and a few workflows but says nothing about farm switching, team invites, password reset or the admin panel. "Refresh Guide" (`index.html:518`) re-fetches the same file. The sidebar still says "v1.0" and "Offline-First & Secure" (`:214-215`) before the status text overwrites it.

## Tasks

### UX-01 Phone navigation: bottom tab bar instead of the 60px icon rail
- **What to change:** At 768px and below, make `.sidebar` a fixed bottom bar (`bottom: 0; left: 0; right: 0; height: 56px; flex-direction: row; width: auto`) with 5 labelled items (Dashboard, Herd, Map, Tasks, More). Put Settings, App Guide, Admin, farm switcher and Sign out under a "More" sheet. Remove `margin-left: 60px` from `.main-content` and add bottom padding plus `env(safe-area-inset-bottom)`. Rebuild the nav as `<nav aria-label="Main"><ul>` with real `<button>` or `<a>` items, `aria-current="page"` on the active one, and an `aria-label` on each icon. Stop `href="#"` changing the URL (prevent default, or use hash routes the Back button understands). Mark "Shutdown Server" `hidden` in the markup and show it only in local server mode, so it never flashes.
- **Files:** `index.html:171-217`, `css/styles.css:89-175`, `:1331-1362`, `js/app.js:890-960`, `:224-226`
- **Done when:** At 360x640 every primary view is one tap away from a labelled bottom bar, no content hides behind it, each item is at least 48px tall, Shutdown is never visible in cloud mode even on first paint, and Tab reaches each item and announces the current page.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### UX-02 Replace blocking alert() and confirm() with toasts, inline errors and a confirm dialog
- **What to change:** Add a small `showToast(message, type)` and a Promise-returning `confirmAction({title, message, confirmLabel, danger})`, using an `aria-live="polite"` region and a reusable dialog. Convert all 26 `alert()` and 8 `confirm()` calls by the categories in Current state: success becomes a self-dismissing toast; validation becomes an inline message next to the field (duplicate tag, duplicate pasture name, 3-point polygon); failures become dismissible banners with a next step ("Check your connection and try again"). Confirms become the styled dialog with the item name in the title and a red confirm button; "Wipe database" requires typing DELETE.
- **Files:** `js/app.js` (lines listed in Current state), `css/styles.css` (toast and dialog styles), `index.html` (live region and dialog markup)
- **Done when:** `grep -nE "\b(alert|confirm)\(" js/app.js` returns nothing; every former success message shows as a toast that disappears after about 4 seconds; every former confirm is a styled dialog usable by keyboard; a screen reader announces toasts.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** UX-04 preferred, not required

### UX-03 Saving, loading and offline feedback; stop double-taps
- **What to change:** Add `withBusy(button, asyncFn, busyLabel)` that disables the button, shows "Saving..." with a spinner, and restores it on success or error. Apply it to every form submit and to import, export, sign-in, sign-up, reset and invite. Add a "Loading your herd..." state for the first data load and for switching farms. Add a header chip using `navigator.onLine` and the `online`/`offline` events ("Online" / "Offline: changes are kept on this phone"); the sync queue itself belongs to the offline brief. On the map show "Loading satellite map..." and a friendly message when tiles fail.
- **Files:** `js/app.js` form handlers (`:1600-1665`, `:1860-1890`, `:2520-2535`, `:2670-2760`, auth handlers), `index.html` (header chip), `css/styles.css` (spinner, disabled button)
- **Done when:** Tapping Save twice quickly creates one record; every submit button visibly changes state while pending; toggling airplane mode changes the header chip within 2 seconds.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### UX-04 Accessible, phone-safe modals
- **What to change:** Give all 6 modals `role="dialog"`, `aria-modal="true"` and `aria-labelledby`, and `aria-label="Close"` on the icon close buttons. Write one `openModal(id)` / `closeModal(id)` pair that focuses the first field, traps Tab, closes on Escape and returns focus to the opener. For the form modals (cattle, task, event, paddock, move) do not close on backdrop tap when any field changed since opening; ask "Discard changes?" instead. Change `max-height: 90vh` to `90dvh` (keep a `vh` fallback). Make the form footer (Cancel and Save) `position: sticky; bottom: 0`. On phones make form modals full-screen.
- **Files:** `index.html:556-1052`, `css/styles.css:768-837`, `:1082-1089`, `js/app.js:1962-2060` and every `classList.add/remove('active')` call (`:2259`, `:2425`, `:2437`, `:2470`, `:2488`, `:2929`, `:3064`, `:3069`)
- **Done when:** At 360x640 the Save button of Add Cattle is visible without scrolling the page; Escape closes a pristine modal; Tab never leaves an open modal; typing a tag then tapping the backdrop does not silently discard it; Lighthouse reports no dialog-name problems.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### UX-05 Touch target sizes, the missing .btn-sm rule and mobile input zoom
- **What to change:** Set `.btn` min-height 44px; define `.btn-sm` (min-height 40px, smaller padding and font); `.modal-close-btn` 44x44; `.task-checkbox` drawn at 24px inside a 44x44 hit area; the team-member remove button, filter pills and tabs at least 40px. Wrap the tappable mini thumbs (`app.js:1002`, `:1371`) in `<button>` elements with 44px hit areas. Add `touch-action: manipulation` on buttons. Set `font-size: 16px` on inputs and selects under 600px so Android and iOS do not zoom on focus.
- **Files:** `css/styles.css:216-228`, `:522-544`, `:573-604`, `:715-726`, `:809-825`, `:931-941`, `:1066-1075`, `:1417-1425`; `js/app.js:824`, `:1002`, `:1371`
- **Done when:** Lighthouse "Tap targets are sized appropriately" passes at 360px on Dashboard, Herd, Tasks, Settings and each modal; focusing a field in Android Chrome does not zoom the page.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** none

### UX-06 Phone layout for dashboard, herd, tasks and profile
- **What to change:** (a) Below 600px make the stat strip a compact 2x2 grid (smaller padding, 1.4rem values) and show it only on Dashboard and Herd. (b) Replace the inline two-column grids in the profile modal (`index.html:622`, `:641`) with classes that collapse to one column under 600px, and cut the 2rem sidebar padding. (c) Let `.profile-tabs` scroll horizontally or shorten labels to Bio, Pedigree, History. (d) Let `.pedigree-parents-row` wrap and drop its `3rem` gap. (e) Turn the four herd filter selects into a search box plus a "Filters" disclosure (`index.html:312-346`). (f) Stack task buttons under the text on narrow screens. (g) Reduce `.main-content` padding to 1rem under 600px. (h) Wrap hover lifts (`translateY(-8px)`, `scale(1.02)`) in `@media (hover: hover)`.
- **Files:** `index.html:236-269`, `:312-346`, `:613-653`; `css/styles.css:178-186`, `:276-342`, `:417-435`, `:470-482`, `:547-557`, `:626-630`, `:915-956`, `:1195-1209`
- **Done when:** At 360px wide `document.documentElement.scrollWidth === innerWidth` on every view, the first cattle card is visible within one screen on the Herd view, and the profile tabs and pedigree chart fit or scroll on purpose.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** UX-01

### UX-07 Pasture map on a phone
- **What to change:** Replace the inline `height: 520px` with a class using `height: 55dvh; min-height: 320px` on phones, plus a "Full-screen map" toggle. Stop the map trapping page scroll (two-finger pan, or a "Tap to use map" cover). Add a "Locate me" control with a clear permission message. Give `.map-drawing-banner` `max-width: calc(100% - 1rem)`, wrapping text and 44px buttons. Show "Map could not load, you may be offline" on `tileerror`. Check the ArcGIS and OSM attribution is shown.
- **Files:** `index.html:365`, `css/styles.css:1526-1530`, `:1602-1647`, `:1650-1693`; `js/app.js:329`, `:1260-1320`, `:3040-3070`
- **Done when:** On a 360x640 phone the map is not taller than the visible area, a one-finger swipe over it scrolls the page unless the user taps to interact, a 4-point boundary can be drawn with thumbs, and with the network off the user sees the offline message instead of a grey box.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** UX-04, UX-05

### UX-08 Form inputs: types, keyboards, autocomplete and sensible requireds
- **What to change:** Login and signup email: `autocomplete="email" inputmode="email"`; login password `autocomplete="current-password"`; signup passwords `autocomplete="new-password"`; name `autocomplete="name"`. Price fields `inputmode="decimal" min="0" step="0.01"`. Tag ID `autocapitalize="characters" autocomplete="off" spellcheck="false"`. Search `type="search" enterkeyhint="search"`. Paddock size `type="number" inputmode="decimal" min="0" step="0.1"` with an "ha" suffix (check with whoever owns the paddock schema, since it is stored as text today). Remove `required` from Date of Birth or add "Approximate age (years)". Add `max` of today on DOB, purchase and sale dates. Add a show/hide password button. Add a separate "Take photo" button using `capture="environment"` beside "Choose from gallery". Give "Cattle Portrait" and "Pasture Boundaries" a `fieldset`/`legend` or a `for`.
- **Files:** `index.html:36-91`, `:315`, `:700-712`, `:716-818`, `:1006`, `:1033`
- **Done when:** On Android the price fields open a numeric keypad, the email field opens the email keyboard, Chrome offers to save the password, an animal with unknown DOB can be saved, and Lighthouse "Form elements have associated labels" passes.
- **Size:** M
- **Suggested model:** haiku
- **Depends on:** none

### UX-09 Undo for deletes and task completion
- **What to change:** When deleting cattle, a task or a pasture, show "Deleted GT002. Undo" for about 8 seconds and call the permanent delete only after the timer ends (or soft-delete with a flag if the database owner prefers). Same for completing a task: toast "Task completed. Undo", which also reverts the automatic history entry. Keep the confirm dialog only for pasture deletion, where the "still has cattle" block stays.
- **Files:** `js/app.js:1510-1530`, `:2030-2060`, `:2090-2120`, `js/db.js` delete methods
- **Done when:** Deleting a cow and tapping Undo within 8 seconds restores it with history, photo and pedigree links; closing the tab during the grace period does not leave half-deleted data.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** UX-02

### UX-10 Empty states, first-run guidance and auth/onboarding fixes
- **What to change:** Add empty states with one clear action for: empty herd on Dashboard and Herd ("Add your first animal", "Import a CSV"), no pastures, no tasks (`#dashboard-task-list`, `#full-task-list`), empty timeline, no team members. Rewrite the signup farm hint as "Farm name (optional)" plus "Joining someone else's farm? Leave this blank and ask the owner to invite your email." Change "Create one free" to "Create account". In onboarding add a "Use my current location" button, make the CSV upload a real `<label for>` or `<button>`, and add "Skip for now". Add `role="alert"` to the three `.auth-error` blocks and `aria-live` to the onboarding status.
- **Files:** `index.html:22-166`, `:283-305`, `:349`, `:412`, `:676`; `js/app.js` render functions (`:1040-1090`, `:1170-1185`, `:1440-1450`, `:1480-1500`)
- **Done when:** A brand-new account sees an "Add your first animal" call to action instead of zeros; every list in the app has an explanatory message when empty; onboarding can be completed on a phone using only the farm name field and taps.
- **Size:** M
- **Suggested model:** sonnet
- **Depends on:** UX-02

### UX-11 Keyboard and screen reader basics: real buttons, focus styles, landmarks, reduced motion
- **What to change:** (a) Add a global `:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }` and stop hiding outlines on inputs. (b) Convert click-only `div`s to `<button type="button">` or `<a>`: stat cards, `.cow-card`, `.paddock-cell`, `.pedigree-node`, `.pasture-cow-pill`, `.task-checkbox` (native checkbox with a label or `role="checkbox"` and `aria-checked`), upload boxes (wrap in `<label>`). (c) Fix landmarks: a `<ul>` inside `<nav aria-label>`, a skip link to `<main id="main">`, one `<h1>` per view (logo becomes a `div`, view title becomes `<h1>`). (d) Alt text "GT002, Nandi" style on card images, `alt=""` on decorative thumbs, and update the profile image alt when a profile opens. (e) Add `@media (prefers-reduced-motion: reduce)` disabling pulse, hover lifts, and modal and view animations. (f) Tabs: `role="tablist"`, `role="tab"`, `aria-selected`, `role="tabpanel"` and arrow-key switching. (g) Set `lang="en-ZA"`.
- **Files:** `index.html:2`, `:171-217`, `:237-261`, `:566`, `:613-617`; `css/styles.css:84-175`, `:735`, `:931-967`; `js/app.js:1052`, `:1187`, `:1492` and the paddock, pedigree and pill renderers
- **Done when:** Tabbing through Dashboard, Herd, Tasks and Settings shows a visible focus ring on every control in a logical order; Enter or Space activates every card and checkbox; Lighthouse Accessibility is 95 or higher on the main views; TalkBack reads meaningful names.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** UX-01

### UX-12 Colour contrast and outdoor readability
- **What to change:** Add `--danger-text: #ff6b81` (about 7:1 on the dark background) and use it for `.auth-error`, inline danger text and outline-danger buttons, keeping `#d90429` for filled buttons. Raise the smallest text to 0.75rem (`.pedigree-role`, `.profile-stat-label`, `.detail-label`, `.photo-picker-controls span`, sidebar footer). Replace the transparent-fill gradient headings with solid text, or add a `@media (forced-colors: active)` fallback. Add a text or icon label for task state (Urgent, Pending, Done) so colour is not the only signal. Record checked contrast ratios in a comment above `:root`. Optionally offer a light or "high contrast" theme for bright sun.
- **Files:** `css/styles.css:9-44`, `:124-137`, `:197-202`, `:488-499`, `:757-761`, `:902-907`, `:1136-1139`, `:1188-1193`, `:1784-1793`; `index.html:209`, `:382`, `:604`
- **Done when:** A contrast checker reports WCAG AA (4.5:1 normal, 3:1 large) for all text on Dashboard, Herd, Tasks, Settings and the auth screens, and task state is readable in greyscale.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** none

### UX-13 Wording clean-up: remove OriginalFarm, Telemetries and jargon
- **What to change:** Replace leftover and jargon strings with plain farmer language. Examples: popup "Telemetries" to "Paddock details" (`app.js:1309`); "Real-time agricultural telemetry & herd metrics" to "Your herd and tasks at a glance" (`app.js:918`, `index.html:226`); "Herd Valuation" to "Herd value (purchase cost)"; "Move Pasture Allocation" to "Move to another paddock"; "Status Priority" to "Priority"; "Grass / Veld Soil Type" to "Veld type"; "Landscape Category (Icon style)" to "Paddock type (changes the icon)"; "Register Name" to "Name"; "Acquired Supplier" to "Bought from"; "Buyer / Sale Vendor" to "Sold to"; "Emergency Actions" to "Danger zone"; "Wipe Database" to "Delete all herd data". Use "paddock" everywhere (or "camp"), not both words. Make the logo letters "CT" in the sidebar (`index.html:173`). Replace placeholders "GT002"/"GT009" with "A001" and "Toast Seagers" with "Vet or your own name". Change the local default "OriginalFarm Farm" to "My Farm" (`app.js:874`). Remove "OriginalFarm" from `styles.css:2`, `app.js:2`, `mockData.js:2` and demo supplier text, `package.json`, and rename `OriginalFarm_Cattleitics.bat` (update any README reference). Make the sidebar version and the "Offline-First & Secure" line accurate for cloud mode.
- **Files:** `index.html`, `js/app.js:2`, `:874`, `:918`, `:1309`, `js/mockData.js`, `css/styles.css:2`, `package.json`, `OriginalFarm_Cattleitics.bat`
- **Done when:** `grep -rniE "originalfarm|telemetr|toast seagers" --include=*.html --include=*.js --include=*.css --include=*.json --include=*.bat .` returns nothing (excluding `node_modules` and git history), and each label above shows the new wording.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### UX-14 Settings screen: safer, clearer actions
- **What to change:** Hide "Load Mock Data" and "Shutdown Server" outside local developer mode (set a `data-mode` attribute on `<body>` from a tiny script in `<head>`, not after load). Move "Wipe Database" into a collapsed "Danger zone" at the bottom with the typed-DELETE dialog from UX-02. Put Export first and show "Last backup: never or date" to nudge backups. Let the two export buttons wrap on phones (`index.html:446`). Show who is signed in plus a Sign out button in Settings. Disable Save Account and Save Setup until a field changes. Add one plain line under Import explaining that existing animals are updated and others are left alone (matches `app.js:2687`, `:2753`).
- **Files:** `index.html:419-511`, `css/styles.css:1283-1329`, `js/app.js:2520-2575`, `:224-262`
- **Done when:** A cloud user never sees Load Mock Data or Shutdown; export buttons stay inside the card at 360px; Wipe needs typing DELETE; Settings shows the last export date.
- **Size:** S
- **Suggested model:** sonnet
- **Depends on:** UX-02

### UX-15 Front-end hygiene: CDN pinning, fonts, head tags, image sizes, inline code
- **What to change:** (a) Pin Supabase to an exact version on jsDelivr and add `integrity` plus `crossorigin="anonymous"`; add `integrity` and `crossorigin` to the Font Awesome link; move Font Awesome (subset), Leaflet and the fonts to local files so a first visit works with no signal (service worker caching stays with the offline brief). (b) Replace the Google Fonts `@import` (`styles.css:7`) with self-hosted `@font-face` and `font-display: swap`. (c) Add `defer` to scripts where load order allows. (d) Add `theme-color`, meta description, `<link rel="icon">`, apple-touch-icon and `<link rel="manifest">` (name, short_name, icons, `display: standalone`, `start_url`), and a better `<title>`. (e) Give every rendered image `width`/`height` or `aspect-ratio`, plus `loading="lazy" decoding="async"` on cards. (f) Generate roughly 400px WebP thumbnails for the 20 MB in `assets/images/` and use them on cards. (g) Move the 151 inline styles into utility classes (`.w-full`, `.flex-center`, `.hidden`, `.text-muted`, `.btn-danger-outline`), replace the 9 inline `onclick` handlers with `addEventListener` or delegation, and define the missing `--transition-speed` variable (`styles.css:347`). (h) Reduce `backdrop-filter` use on cards.
- **Files:** `index.html:3-18`, `:1054-1057` and the whole file for inline styles; `css/styles.css:7`, `:41`, `:43`, `:284`, `:347`, `:615`; `js/app.js:259`, `:537`, `:610`, `:637`, `:824`, `:1002`, `:1317`, `:1371`; `assets/images/`
- **Done when:** Every third-party tag in `index.html` has an exact version and `integrity`; Lighthouse shows no missing icon, manifest or meta warnings; `grep -c 'style="' index.html` is under 30; `grep -c "onclick=" index.html js/app.js` is 0 for both; first-screen images on the Herd view total under 1 MB; CLS under 0.1.
- **Size:** L
- **Suggested model:** sonnet
- **Depends on:** none

### UX-16 Fix the in-app user manual
- **What to change:** Stop fetching the developer `README.md` (`app.js:3137`). Serve a short farmer-facing guide from static HTML inside the app, covering only: adding cattle, importing a CSV, moving cattle, tasks and the vet log, drawing a paddock, inviting team members, backing up, signing out. Remove Node.js, `npm start`, the `.bat` file, Shutdown Server, IndexedDB mode, the hardcoded Vercel URL and the technical mode table. Make the fallback CSV column list match the real template. Remove "Refresh Guide" and the regex Markdown renderer (`parseMarkdownToHTML`, `app.js:3178-3244`). Start headings at `<h2>` and add a short contents list. The wording itself is a documentation task covered elsewhere; this task only changes where the guide comes from and what the view does.
- **Files:** `index.html:513-524`, `js/app.js:3122-3244`
- **Done when:** The App Guide opens with no network and no server (no `fetch('/README.md')`), contains no developer instructions, and `grep -niE "originalfarm|npm start|IndexedDB|vercel" ` finds nothing in the guide text.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### UX-17 Breed and option lists that fit Southern African farms
- **What to change:** Add Afrikaner, Drakensberger, Boran, Simmentaler, Angus, Hereford, Beefmaster, Santa Gertrudis, Brangus and "Other" (type it in) to the breed filter and the Add Cattle form, built from one JS array plus any breed already used on the farm. Add a one-line help text for Heifer and Steer. Add Bushveld, Thornveld, Grassveld and Karoo veld types to the paddock form (`index.html:1012-1018`). Label units clearly ("R" for rand, hectares).
- **Files:** `index.html:318-332`, `:726-744`, `:1012-1018`, `js/app.js` (dropdown population)
- **Done when:** A farmer with Afrikaner or Drakensberger cattle can record them without choosing "Crossbreed", the filter lists the same breeds as the form, and no hardcoded breed `<option>` remains in `index.html`.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** none

### UX-18 Small fixes (batch)
- **What to change:** (1) `<ul>` inside `<nav>` or switch to `div`s (`index.html:186`). (2) Use the `hidden` attribute instead of inline `display:none` toggling. (3) Hover styling on stat cards only under `@media (hover: hover)`. (4) `aria-pressed` on the task filter buttons (`index.html:406-409`). (5) Make `#paddock-detail-meta` a plain badge, not a `span.btn` with `pointer-events: none` (`:379`). (6) Add `.btn-danger-outline` and remove inline overrides (`:382`, `:604`). (7) Replace the example bull name in the insemination placeholder (`:777`). (8) Shorten `modalSlideUp` and `fadeIn` to 0.2s. (9) Add a `<noscript>` message. (10) Add a clear (x) button to the search field. (11) Sort breed and paddock option lists alphabetically.
- **Files:** `index.html`, `css/styles.css`
- **Done when:** Each of the 11 items is visible in the diff or confirmed in the browser, and Lighthouse accessibility shows no list-structure or ARIA errors.
- **Size:** S
- **Suggested model:** haiku
- **Depends on:** UX-11

## Out of scope
- HTML escaping of user text (the `esc()` helper exists).
- CSV import behaviour and task field mapping.
- Database security, row-level security and soft-delete schema design (UX-09 states only a preference).
- Offline queueing, the service worker and caching strategy (UX-03 and UX-15 add only indicators, a manifest and static head tags).
- Splitting `js/app.js` into modules.
- New farm features (weights, breeding records, stocking-rate calculations).
- Writing the user documentation text itself (UX-16 changes only how the guide is delivered).
- Translation into Afrikaans, Zulu, Xhosa or Sesotho (worthwhile later).
- Legal copy (terms and privacy policy).

## How to verify the whole brief
1. Serve the app locally and open Chrome DevTools device mode at 360x640 and 412x915. Walk through: sign up, onboarding, add a cow with a photo, draw a paddock on the map, move the cow, add and complete a task, export CSV, delete the cow and undo, sign out. Nothing should scroll sideways and every action should be reachable with one thumb.
2. Run Lighthouse (mobile) on Dashboard and Herd: Accessibility 95 or higher, Best Practices 95 or higher, no tap-target failures, no missing icon, manifest or meta warnings, CLS under 0.1.
3. Run `grep -nE "\b(alert|confirm)\(" js/app.js` (expect none), `grep -c 'style="' index.html` (expect under 30), `grep -c "onclick=" index.html js/app.js` (expect 0 each), and `grep -rniE "originalfarm|telemetr" . --include=*.html --include=*.js --include=*.css` (expect none).
4. Check every third-party `<script>` and `<link>` in `index.html` for an exact version and an `integrity` attribute.
5. Keyboard test with Tab only, then TalkBack on Android: every control is reachable, focus is visible, modals trap focus and close on Escape, toasts are announced.
6. Throttle to Slow 3G, then Offline, in DevTools: the app shows saving and offline indicators, the map shows a friendly failure message, and the App Guide still opens.
7. Check each task's "Done when" line, ideally on a real Android phone.
