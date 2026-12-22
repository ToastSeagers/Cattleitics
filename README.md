# Cattleitics

**Cattleitics** is a free, open-source cattle herd and pasture management web application built for small-scale farmers in Southern Africa. Manage beef cattle records, family pedigrees, expected calvings, veterinary tasks and pasture logistics, all from your phone or computer.

**Live App**: [cattle.seagers.co.za](https://cattle.seagers.co.za)

---

## Key Features

*   **Cloud herd records**: Your cattle data is stored in the cloud, so you can open it on a phone, tablet or computer. You must sign in. Your farm's records belong to your farm, and team members you invite share them.
*   **Paddock map**: See your paddocks with head counts and cow portraits. Tap a cow to open its profile.
*   **Excel import and export**: Download your whole herd as an Excel file at any time. Import Excel (or CSV) to bring in existing records. You check the file before anything is saved. An import merges by tag and keeps photos and history.
*   **Dosing and budget**: Record scale or estimated weights, then see how much medicine to buy, what it costs and the dose for each animal, from the doses you type in. It is not veterinary advice.
*   **Paddock manager**: Add, edit and delete paddocks. A paddock with cattle still in it cannot be deleted.
*   **Cattle profiles and pedigree**: Keep biological details, pregnancy dates and purchase and sale amounts. View mother, father and offspring links.
*   **Tasks and vet log**: Plan vaccinations and other jobs. Completing a task adds an entry to the cow's history.
*   **Photos**: Take or upload a photo of each animal. Photos are compressed before saving.

**Offline use is not finished.** The app needs an internet connection to sign in and to load and save your records. Working without signal and syncing later is planned but not built yet.

**Demo data is fictional.** The sample herd that ships with the app is made up. It is not a real farm.

---

## Getting Started (Online)

### 1. Create an Account
1. Visit [cattle.seagers.co.za](https://cattle.seagers.co.za)
2. Click **"Create one free"** on the sign-in screen
3. Enter your farm name, email, and a password
4. You're in!

### 2. Import Your Herd
When you first sign in, you'll see an onboarding screen:
1. **Download the Excel template**: open it in Excel, LibreOffice or Google Sheets
2. Fill in your cattle details (Tag ID, Name, Breed, Gender, etc.)
3. **Upload the completed file** back into the app
4. Click **"Start Using Cattleitics"**

You can also skip the import and add cattle one by one using the **+ Add Cattle** button. Importing again later merges by tag, so it will not wipe your photos or history.

### 3. Exporting Your Data
Your data is always yours. Go to **Data Settings** and click:
- **Spreadsheet (Excel)**: downloads an Excel file of your herd
- **Full backup (JSON)**: downloads a backup of all records

This means even if the app disappears tomorrow, you still have your herd records in a standard format.

---

## Standard Workflows

### Rotating Cattle Between Pastures
- **From the Map**: Click a paddock → find the cow → click it → click **Move Pasture** → select destination → confirm
- **From the Herd**: Click a cow card → click **Move Pasture** in the profile sidebar
- Every move is automatically logged in the cow's history timeline

### Redefining Pasture Boundaries
1. Go to **Pasture Map** → click **Add Pasture**
2. Enter name, size, veld type, and landscape category
3. To edit or delete, click the paddock card and use the detail panel buttons
4. The app blocks deletion if cattle are still assigned to that pasture

### Completing Health & Vaccination Tasks
1. Go to **Task Board** to see pending and urgent tasks
2. Click the checkbox to mark complete
3. If the task targets a specific cow, a medical log entry is automatically added to that cow's timeline

---

## Sharing with Other Farmers

Simply send them the link: **[cattle.seagers.co.za](https://cattle.seagers.co.za)**

They create their own free account and start managing their herd. No installation is needed. It works in a web browser on a phone or computer with an internet connection.

---

## Data Safety

- **Cloud storage**: Your data is stored in a hosted PostgreSQL database (Supabase). Sign-in is required to read or change it
- **Export anytime**: Download an Excel file or a JSON backup from Data Settings
- **Your data, your control**: Even without the app, your exported Excel file opens in any spreadsheet program
- **Open source**: The full code is available on [GitHub](https://github.com/ToastSeagers/Cattleitics)

---

---

## For Developers

*Farmers can stop reading here.*

### How the app is built
Plain HTML, CSS and JavaScript with no build step. Vercel serves the files in the repository root as static files, and the data lives in Supabase. Pushing to `main` deploys to production. `.vercelignore` keeps `docs/`, `supabase/`, `data/`, `server.js`, scripts and other markdown files off the public site. `README.md` stays because the app fetches it for its in-app manual.

### Security headers and the Content-Security-Policy
`vercel.json` sets HSTS, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy, a permissions policy and a Content-Security-Policy that lists only the hosts the page really loads: Supabase (including `wss:`), the jsDelivr, unpkg and cdnjs libraries, Google Fonts, and the OpenStreetMap and Esri map tiles. **The policy still allows `'unsafe-inline'` for scripts and styles**, because `index.html` uses inline scripts, inline styles and inline event handlers. That weakens the protection against injected scripts. Removing the inline code (UX-15) is what lets us drop it.

### Third-party files
Font Awesome, Supabase and Leaflet are pinned to exact versions with Subresource Integrity hashes in `index.html`. When you change a version, recompute the hash from the exact file served at that URL.

### Optional local mode (one computer only)
You can run the app on one computer with `node server.js` (Node.js required, port 3000, or the Windows launcher `Cattleitics.bat`). Data is then saved as files in `data/` and is not synced to the cloud or to any other device. It is optional and meant for a single computer. It still loads its libraries from the internet, so it is not an offline mode. The server is for personal use on localhost only. Opening `index.html` directly from disk is not supported.

### Database
The `supabase/` folder holds the migrations. Database changes are migration files, reviewed before they are applied.

### Keeping the free Supabase project awake
`.github/workflows/keep-alive.yml` pings the project twice a week so it does not pause.

### Contributing and security
See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Do not commit real farm data or photos.

## License

MIT, free to use, modify and distribute. Source code: [GitHub](https://github.com/ToastSeagers/Cattleitics).
