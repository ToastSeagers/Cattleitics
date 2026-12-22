# Back up your data
_Written for Cattleitics version 1.0._

## What you will do
Download a copy of your farm records to your phone or computer, and bring it back if you need to. Your records are then safe, even if something goes wrong.

This page is written for a computer, so it says "click". The same buttons work on a phone.

## Before you start
- You are signed in and online.
- About 2 minutes.

## What each file holds
| File | Holds | Does not hold | Use it for |
|---|---|---|---|
| **Spreadsheet (Excel)** (`cattleitics_herd_<date>.xlsx`) | One row per animal, with the main details, latest weight and money records. | Photos, history, tasks, paddock drawings. | Opening in Excel. Sharing a list with a buyer or adviser. |
| **Full backup (JSON)** (`cattleitics_backup_<date>.json`) | Everything: animals with photos and history, tasks, paddocks and their boundaries, farm name and location, your prices and your dosing products. | Team members. | A complete backup you can restore. |

## Steps: download a backup
1. In the sidebar, click **Data Settings**. On a phone, tap **More**, then **Data Settings**.
2. Find the **Backup & Export Data** card.
3. Click **Full backup (JSON)** for a full backup. Click **Spreadsheet (Excel)** for a spreadsheet.
   Above the buttons, a line says `Last full backup: ...` with the date. It says `never on this device` until you make one. The app remembers this on your own phone or computer only.
   ![The Backup & Export Data card with the Full backup (JSON) and Spreadsheet (Excel) buttons](../images/backup-card.jpg)
4. Find the file in your **Downloads** folder.
5. Copy it somewhere safe, away from your phone, for example email it to yourself or put it on a computer or memory stick.

Do this regularly, for example once a month, and before any big change.

**Careful:** The file holds all your farm's records. Keep it private.

## Steps: restore a JSON backup
Restoring adds your backup's records to the farm. It does not delete anything.

1. In **Data Settings**, find **Import Spreadsheet Data**.
2. Click the box **Click to import Excel, CSV or JSON**, and choose your `.json` backup.
3. Read the box called **Restore this backup?**. It says how many animals, paddocks and tasks are new and how many are already there.
4. Click **Restore**.
5. If the backup is from a farm with a different name, the app asks **Rename your farm?**. Click **Keep "<your farm name>"** to leave the name alone.
   ![The Restore this backup? box, with the number of new and existing animals, paddocks and tasks and the Cancel and Restore buttons](../images/restore-backup-dialog.jpg)

A message says how many animals were added and updated, and how many paddocks and tasks were added.

## How a restore works
- **Animals** are matched by **Tag ID**. A new tag is added. An existing tag is updated with the backup's values. Photos and history in the backup are added. The backup file holds the pictures themselves, not links to them, so it needs a connection while it is being made if you are signed in. History already there is kept.
- **Animals not in the backup** stay as they are.
- **Paddocks** are added if you do not have one with the same internal code. Existing paddocks are not changed.
- **Tasks** are added unless you already have one with the same title, due date and target.
- **Prices and dosing products** are brought back only if the farm has none.
- **Nothing is removed.** An animal you deleted comes back. Records you changed after the backup are overwritten with the backup's values.

## Steps: start again from a backup
Only do this if you really want to clear your herd. Only an owner or an admin can.

1. In **Data Settings**, find **Danger zone** and click it to open it.
2. Click **Delete all herd data**.
3. In the box, click **Download backup first** and save the file.
4. Type your farm name where the box asks, then click **Delete all animals**.

All animals and their history are deleted. Tasks, paddocks and settings are kept. To bring the animals back, restore the JSON file as above.

## What happens next
Your records show in **Cattle Herd**, on the **Dashboard** and on the **Paddock Map**.

## Common problems
- **`No cattle records found to export.`** There are no animals to put in a spreadsheet.
- **`No records found to export.`** There is nothing at all to put in a JSON file.
- **`Failed to read this file. Ensure it is a valid Cattleitics backup (.json).`** The file is not a Cattleitics JSON backup, or it was damaged. Try an earlier one.
- **`This file is not a usable backup: ... Nothing was changed.`** The text after the colon says what is wrong, for example `the list of animals ("cattle") is missing.` Use a backup made with **Full backup (JSON)**.
- **`Could not restore this backup: ...`** The restore stopped. Check your connection, then try again. Restoring twice is safe.
- **The Delete all animals button is grey.** Type the farm name exactly, as shown in the box.
- **`Only a farm owner or admin can wipe the herd.`** Ask an owner or admin.
- **`There are no animals to delete.`** The herd is already empty.

## Related pages
- [Move from a spreadsheet](move-from-a-spreadsheet.md)
- [Your data and privacy](../about/your-data-and-privacy.md)
- [Troubleshooting](../help/troubleshooting.md)
