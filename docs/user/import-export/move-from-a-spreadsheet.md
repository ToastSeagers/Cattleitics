# Move from a spreadsheet
_Written for Cattleitics version 1.0._

## What you will do
Bring your herd from an Excel or LibreOffice sheet into Cattleitics in one go, using a spreadsheet file (CSV). You save hours of typing, and you can repeat the import later to update many animals at once.

This page is written for a computer, so it says "click".

## Before you start
- Your herd is in a spreadsheet with one row per animal and the column names in the first row.
- Your paddocks already exist in Cattleitics. The import does not create paddocks. See [Draw and edit paddocks](../your-farm/draw-paddocks.md).
- About 15 minutes for the first import.

> **Example only.** The dates, products and amounts on this page are examples to show how Cattleitics works. They are not advice. Ask your own vet for vaccination, dosing and withdrawal-period advice for your herd. For tax, contracts, brand registration or movement permits, ask a qualified adviser or the relevant authority.

## Steps
1. Get the template. In **Data Settings**, click **Download CSV template** under the import box. On the setup screen you see when you first sign in, click **Download Template**. Either one saves `cattleitics_herd_template.csv`.
2. Open the file in your spreadsheet program. Read the safety tips below first, so Excel does not change your tags and dates.
3. Replace the example row with your own animals. Only **Tag ID** is required.
4. Save as **CSV UTF-8 (Comma delimited)**. A comma or a semicolon separator both work.
5. In the sidebar, click **Data Settings**.
6. Find **Import Spreadsheet Data**. Click the box **Click to Import CSV or JSON** and choose your file. A note under it says that animals with a tag already in your herd are updated and nothing is deleted.
   ![The Import Spreadsheet Data card with the Click to Import CSV or JSON box and the Download CSV template button](../images/import-card.jpg)
7. Read the message. It says how many animals were added and updated, and lists any rows that were skipped.
8. Open **Cattle Herd** and check a few animals.

On the first-time setup screen, click **Choose your completed CSV file** instead.

## The columns
Columns are found by the names in the first row. The order does not matter and extra columns are ignored. Capital letters, spaces and brackets in the name do not matter either.

| Column | What goes in it | Allowed values | Example |
|---|---|---|---|
| **Tag ID** | The ear tag or brand number. Required. | Any text. Also accepted as `Tag`, `Ear Tag` or `Tag Number`. Spaces are trimmed and letters made capital. | `NGU-001` |
| **Name** | The animal's name. | Any text. | `Bessie` |
| **Breed** | The breed. | Any text. If empty on a new animal, it becomes `Nguni`. | `Bonsmara` |
| **Gender** | Cow, bull and so on. | `Cow`, `Bull`, `Heifer`, `Steer`, `Calf`. Also `Female` (read as Cow) and `Male` (read as Bull). Also accepted as `Sex`. If empty on a new animal, it becomes `Cow`. | `Heifer` |
| **Date of Birth** | Date of birth. | `2019-05-15`, `2019/05/15` or `15/05/2019`. Day first, so `05/06/2019` is 5 June. Also accepted as `DOB` or `Birth Date`. | `2019-05-15` |
| **Status** | Where the animal stands. | `Active`, `Sold`, `Deceased`, `Missing`. Also `Dead` or `Died` (read as Deceased), and `Lost` or `Stolen` (read as Missing). If empty on a new animal, it becomes `Active`. | `Active` |
| **Current Paddock** | The paddock now. | The name or id of a paddock already in Cattleitics. Capitals do not matter. Optional. | `House Paddock` |
| **Is Pregnant (TRUE/FALSE)** | In calf or not. | `TRUE`, `YES`, `Y`, `1` or `FALSE`, `NO`, `N`, `0`. | `TRUE` |
| **Expected Calving Date** | Due date. | A date, as for **Date of Birth**. | `2027-02-10` |
| **Insemination Method** | How she was served. | Any text. | `AI` |
| **Dam Tag** | The mother's tag. | A tag. Make sure that animal is in your herd. | `NGU-014` |
| **Sire Tag** | The father's tag. | A tag. Make sure that animal is in your herd. | `NGU-100` |
| **Purchase Date** | When you bought it. | A date. | `2020-03-10` |
| **Purchase Price (ZAR)** | What you paid. | A number. `12000`, `R12 000`, `12,000` and `12000,50` all work. | `12000` |
| **Supplier** | Who you bought from. | Any text. | `Local Auction` |
| **Sale Date** | When you sold it. | A date. | `2027-06-01` |
| **Sale Price (ZAR)** | What you were paid. | A number, as for **Purchase Price (ZAR)**. | `15000` |
| **Buyer** | Who bought it. | Any text. | `Example Buyer` |

Photos and event history cannot be imported from a CSV file.

## How matching works
The app matches each row to an animal by its **Tag ID**, after trimming spaces and making letters capital. `ngu-001` and `NGU-001` are the same animal.

| If the tag... | The app... |
|---|---|
| is new | Adds a new animal. Empty cells get the standard values, such as breed `Nguni`. It starts a history with `Profile imported via CSV spreadsheet.` |
| already exists | Updates that animal. |
| appears twice in the file | Keeps the first row and skips the second. The app tells you the line number. |

## What an import keeps and what it changes
- **Keeps:** photos, history, and animals that are not in the file. Nothing is deleted.
- **Changes:** only the cells you filled in. An empty cell leaves the old value as it is.
- **Cannot clear a value.** You cannot blank out a field with an empty cell. Edit the animal in the app to clear it.
- **Does not create:** paddocks. A **Current Paddock** that does not exist is left empty (`No paddock yet`), and the row is still imported.
- **Skips a whole row** if one cell in it is wrong. The rest of the file still imports.

## Safety tips for Excel and LibreOffice
Excel often changes data when it opens a CSV. Avoid these problems:

1. Do not double-click the file. Open Excel first, then use **Data**, **From Text/CSV**.
2. Set the **Tag ID** and every date column to **Text** before loading, so tags like `007` keep their zeros and dates stay as you typed them.
3. In LibreOffice, the text import box lets you choose **Text** for a column. Do the same there.
4. Type dates as `2019-05-15`. That form cannot be mixed up between day and month.
5. Save as **CSV UTF-8**. Plain **CSV** can turn letters such as e with an accent into odd symbols.
6. Check the file in Notepad before importing. Dates and tags should look as you want.

The steps above for Excel and LibreOffice are general. Menu names change between versions.

## Opening the Cattleitics export
**Spreadsheet (CSV)** in **Data Settings** gives a file you can open in Excel. Use the same safety tips. Good to know:
- It lists every animal, including sold and deceased ones.
- **Current Paddock** shows the paddock's name. It imports back into the same farm, and a paddock id works too.
- It does not include photos or history. Use **Full backup (JSON)** for those. See [Back up your data](backups.md).
- A cell that starts with `=`, `+`, `-` or `@` gets a `'` in front so Excel does not treat it as a formula. The import removes it again.

## What happens next
New animals appear in **Cattle Herd** and on the **Dashboard**. Animals with a valid **Current Paddock** appear on the **Paddock Map**. The others appear on the **Unassigned** card.

## Common problems
Rows with problems are listed as `Line 4: NGU-007: <message>`. The app shows the first few only. Fix them and import the whole file again. Animals already imported are updated, not duplicated.

- **`The file is empty.`** Choose the right file, and check it has data.
- **`The first row must name the columns, and one must be "Tag ID".`** The first row must be the column names, and one must be **Tag ID**.
- **`Gender "X" is not one of Cow, Bull, Heifer, Steer, Calf`** Fix that cell.
- **`Status "X" is not one of Active, Sold, Deceased, Missing`** Fix that cell.
- **`"X" is not TRUE or FALSE`** Use `TRUE` or `FALSE` in the pregnancy column.
- **`Date "X" is not a real date (use YYYY-MM-DD or DD/MM/YYYY)`** The date is not a real one, for example `31/02/2020`, or Excel changed it. Retype it as `2019-05-15`.
- **`"X" is not an amount`** Use numbers only in the price columns.
- **`No ear tag`** The row has no **Tag ID**.
- **`Paddock "X" is not on this farm, so the paddock was not set (use a paddock name from Paddocks, or leave it empty)`** Add the paddock first, or fix the name, then import again. This is a note, not an error.
- **`X: the tag is already on line N, so this duplicate row was skipped and the first one kept`** The same tag is in the file twice. Fix the second row if it is a different animal.
- **`No animals were imported.`** Every row had a problem. Read the lines under the message.
- **`Please choose a .csv or .json file.`** Save your sheet as CSV first.
- **`The spreadsheet could not be saved: ...`** The save failed. Check your connection and try again.
- **Tags look different after import.** Capital letters and trimmed spaces. This is on purpose.

## Related pages
- [Back up your data](backups.md)
- [Add and edit cattle](../your-herd/add-and-edit-cattle.md)
- [Troubleshooting](../help/troubleshooting.md)
