# Your data and privacy
_Written for Cattleitics version 1.0._

_Draft, not yet in force. Before anyone relies on this page: a qualified person must review it against South African data-protection law (POPIA). The owner must fill every [PLACEHOLDER], confirm the hosting region with Supabase and Vercel, and confirm the support-access wording matches the decision in DATA-09. Check each statement against the live app again just before publishing._

## What this page is about
This page explains, in plain words, what Cattleitics keeps about you and your farm, where it is kept, who can see it, and how you can take it out or remove it.

Cattleitics is run by one person, called "the operator" on this page. Contact: [PLACEHOLDER: operator name and contact email].

## What we store
When you use Cattleitics, we store:

- **Your account:** your email address, your full name and your password. The password is stored in a scrambled form that nobody can read back, not even the operator.
- **Your farm:** the farm name and, if you set one, the pin you placed on the map for your farm location. You can change it in **Data Settings**, under **Farm Setup**, with **Change farm location**.
- **Your herd records:** everything you type about your cattle. That includes tag numbers, names, breeds, dates of birth, pregnancy details, parents, purchase and sale dates, prices, who you bought from and sold to, and the history and events you log.
- **Photos:** the photos you take or upload of your animals. The app makes them smaller before saving. When you are signed in, each photo is kept as a file with a long random web address. Only members of your farm can add or remove photos, and nobody can list them, but anyone who has a photo's exact address can open that one photo. The rest of the animal's record is never shown that way.
- **Your paddocks:** names, sizes, veld types, notes and the boundaries you draw on the map.
- **Tasks:** the jobs you plan on the **Task Board**.
- **Your team:** who belongs to your farm and their role (owner, admin or member).
- **A copy on your phone:** so you can read your farm's records without signal, the app keeps a copy of them on your phone. Signing out removes this copy, with the saved photos and map pictures. Events you recorded without signal stay on the phone until they are sent, or until you choose to delete them when you sign out. No sign-in details are kept in it. See [Use Cattleitics without signal](../using-it-without-signal.md).

Some of this can be about other people, for example the name of someone you sold cattle to. Only enter what you need for your records.

## Where it is stored
- Your records and your account are stored with **Supabase**, a company that runs online databases. You must sign in to read or change them.
- The app itself (the pages you load) is served by **Vercel**, a web hosting company.
- The country or region where the data is kept: [PLACEHOLDER: hosting region, to be confirmed with Supabase and Vercel]. It may be outside South Africa.

When you open the map or the app, your phone also loads map pictures and other files from outside services: OpenStreetMap and Esri (map pictures), Google Fonts (lettering), and jsDelivr, unpkg and cdnjs (parts of the program). These services see your internet address, like any website you visit. They do not receive your herd records.

## Who can see your data
- **Your farm team.** Everyone you add to your farm can see that farm's records. Owners and admins can manage the team. An owner or admin can delete the whole herd. See [Add people to your farm](../team/add-people.md).
- **The operator, for support.** The operator has a "superadmin" account that can open any farm's data. It is there to help when something goes wrong. The operator can also see a list of accounts (name, email address, the date you signed up and the date you last signed in) and a count of the cattle, paddocks and tasks on each farm. [PLACEHOLDER: describe the support-access rules chosen in DATA-09, for example whether the operator only looks when you ask, and whether you can see when it happened.]
- **Nobody else.** Farms cannot see each other's records.

We may have to share data if the law requires it, for example a court order.

## What we do not do
- We do not sell your data.
- We do not show adverts.
- We do not use tracking or advertising cookies, and the app has no visitor analytics. Your browser keeps a small sign-in key so you stay signed in. That is all.

[PLACEHOLDER: owner to confirm these three statements are still true at publishing time.]

## Take your data out
Your records are yours. You can download them at any time.

1. In the sidebar, tap **Data Settings**.
2. Under **Backup & Export Data**, tap **Spreadsheet (Excel)** for a spreadsheet file of your herd.
3. Or tap **Full backup (JSON)** for a fuller backup file. It holds your cattle and their history, tasks, paddocks and farm location.

Keep a copy somewhere safe, away from your phone. See [Backups](../import-export/backups.md).

## Delete your data
- **Delete your herd.** An owner or admin can go to **Data Settings** and use **Delete all herd data** in the **Danger zone**. This removes all animals and their history. Tasks, paddocks and settings are kept. It cannot be undone, so export a backup first.
- **Delete your account or the whole farm.** At the moment you cannot do this yourself in the app. Ask the operator at [PLACEHOLDER: contact email]. We will reply within [PLACEHOLDER: number] days.
- **Backup copies.** Supabase may keep backup copies of the database for a short time after you delete something. [PLACEHOLDER: how long, once checked on the current Supabase plan.]

## Keeping it safe
- Your connection to the app is encrypted, so others on the network cannot read it.
- You must sign in to see any farm data. Each farm's data is locked so only its team, and the operator for support, can open it.
- Choose a strong password of at least 8 characters, and do not share your account. Add each person to the team with their own account instead.
- If you think someone else has used your account, change your password in **Data Settings** under **My Account**, and tell the operator.

No online service is perfectly safe. If we learn that your data was exposed, we will tell you and the relevant authority as the law requires.

## Your rights
South Africa's Protection of Personal Information Act (POPIA) gives you rights over your personal information. These include asking what we hold about you, asking us to correct it, and asking us to delete it. Contact the operator to use these rights. You may also complain to the Information Regulator.

## Children
Cattleitics is meant for adults who run or work on a farm. Do not create an account for anyone under 18. [PLACEHOLDER: confirm the age with the reviewer.]

## Changes to this page
If we change this page in an important way, we will tell you in the app or by email before the change takes effect, where possible. The date at the top of the page shows the latest version.

Last updated: [PLACEHOLDER: date, for example 5 December 2026].

## Related pages
- [Terms of use](terms.md)
- [Backups](../import-export/backups.md)
- [Add people to your farm](../team/add-people.md)
