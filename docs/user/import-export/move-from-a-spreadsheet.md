# Move from a spreadsheet
_Written for Cattleitics version 1.0._

## What you will do
Bring your herd from an Excel or LibreOffice sheet into Cattleitics in one go, using an Excel file (`.xlsx`). A spreadsheet file (CSV) is also accepted. You save hours of typing, and you can repeat the import later to update many animals at once.

This page is written for a computer, so it says "click".

## Before you start
- Your herd is in a spreadsheet with one row per animal and the column names in the first row.
- Your paddocks already exist in Cattleitics. The import does not create paddocks. See [Draw and edit paddocks](../your-farm/draw-paddocks.md).
- About 15 minutes for the first import.

> **Example only.** The dates, products and amounts on this page are examples to show how Cattleitics works. They are not advice. Ask your own vet for vaccination, dosing and withdrawal-period advice for your herd. For tax, contracts, brand registration or movement permits, ask a qualified adviser or the relevant authority.

## Steps
1. Get the template. In **Data Settings**, click **Download Excel template** under the import box. On the setup screen you see when you first sign in, click **Download Template**. Either one saves `cattleitics_herd_template.xlsx`.
2. Open the file in Excel, LibreOffice or Google Sheets. Every column is set to text, so tags like `22-7` or `007` and typed dates stay as you typed them.
3. Replace the two example rows with your own animals. Only **Tag ID** is required. Keep only the tag in **Tag ID** and put the name in **Name**.
4. Save the file.
5. In the sidebar, click **Data Settings**.
6. Find **Import Spreadsheet Data**. Click the box **Click to import Excel, CSV or JSON** and choose your file.
   ![The Import Spreadsheet Data card with the box Click to import Excel, CSV or JSON and the Download Excel template button](../images/import-card.jpg)
7. If **Check before importing** opens (see below), read it, then click **Import**.
8. Read the message. Then open **Cattle Herd** and check a few animals.

When it works, the message says `Imported: N cattle added, N updated. Existing photos and history were kept, and cattle that were not in the file were left as they are.` Rows that were skipped are listed under it.

On the first-time setup screen, click **Choose your completed file** instead.

Only the first sheet of an Excel file is read. Keep your herd list on that sheet.

## Check before importing
This box opens when your herd already has animals. It also opens when one animal seems to be in your file twice. Nothing is saved until you click **Import**. **Cancel**, or closing the box, saves nothing. It says, for example: `This file has 108 animals: 70 new, 8 already in your herd (they will be updated), and 30 that may already be in your herd under another tag. Nothing is deleted.`

Under **These look like animals you already have.** are rows whose tag is not an exact match, but which are probably an animal you already have. Each one shows the row's tag and name, and `Same animal as <tag>, <name>, born <date>. It keeps the tag <tag>.` If that animal has no **Other ID** yet, the line also says the row's tag becomes its Other ID, so the number in your file is not lost.
- Leave the tick, and the row updates that animal. It keeps its old tag.
- Remove the tick, and the row is added as a new animal.

Under **These rows look like another row in your file.** are pairs of rows that seem to be one animal. Each one shows `Same animal as the row <tag>, <name>. It keeps the tag <tag>, and <this row's tag> becomes its Other ID.`
- Leave the tick, and the two rows become one animal. The first row keeps its tag and takes what it lacks from the second.
- Remove the tick, and both are added.

The first line may then end with, for example, `1 row in the file looks like another row.`

The box also lists the rows with problems, such as `Line 4: ...`. With an empty herd, and no rows that look alike, there is no check.

## The columns
Columns are found by the names in the first row. The order does not matter and extra columns are ignored. Capital letters, spaces and brackets in the name do not matter either.

The template has its columns in this order: Tag ID, Other ID, Name, Breed, Gender, Date of Birth, Status, Current Paddock, Is Pregnant (TRUE/FALSE), Expected Calving Date, Insemination Method, Dam Tag, Sire Tag, Estimated Weight (kg), Purchase Date, Purchase Price (ZAR), Supplier, Sale Date, Sale Price (ZAR), Buyer.

| Column | What goes in it | Allowed values | Example |
|---|---|---|---|
| **Tag ID** | The ear tag or brand number. Required. | Any text. Also accepted as `Tag`, `Ear Tag` or `Tag Number`. Spaces are trimmed and letters made capital. | `NGU-001` |
| **Other ID** | A second number, such as a birth number or old tag. Optional. | Any text. Also accepted as `Birth ID`, `Birth Number`, `Old Tag` or `Second ID`. Spaces are trimmed and letters made capital. | `B19-07` |
| **Name** | The animal's name. | Any text. | `Bessie` |
| **Breed** | The breed. | Any text. If empty on a new animal, it becomes `Nguni`. | `Bonsmara` |
| **Gender** | Cow, bull and so on. | `Cow`, `Bull`, `Heifer`, `Steer`, `Calf`. Also `Female` (read as Cow) and `Male` (read as Bull). Also accepted as `Sex`. If empty on a new animal, it becomes `Cow`. | `Heifer` |
| **Date of Birth** | Date of birth. | A real Excel date, or typed as `2019-05-15`, `2019/05/15` or `15/05/2019`. Day first, so `05/06/2019` is 5 June. Also accepted as `DOB` or `Birth Date`. | `2019-05-15` |
| **Status** | Where the animal stands. | `Active`, `Sold`, `Deceased`, `Missing`. Also `Dead` or `Died` (read as Deceased), and `Lost` or `Stolen` (read as Missing). If empty on a new animal, it becomes `Active`. | `Active` |
| **Current Paddock** | The paddock now. | The name or id of a paddock already in Cattleitics. Capitals do not matter. Optional. | `House Paddock` |
| **Is Pregnant (TRUE/FALSE)** | In calf or not. | `TRUE`, `YES`, `Y`, `1` or `FALSE`, `NO`, `N`, `0`. | `TRUE` |
| **Expected Calving Date** | Due date. | A date, as for **Date of Birth**. | `2027-02-10` |
| **Insemination Method** | How she was served. | Any text. | `AI` |
| **Dam Tag** | The mother's tag. | A tag. Make sure that animal is in your herd. | `NGU-014` |
| **Sire Tag** | The father's tag. | A tag. Make sure that animal is in your herd. | `NGU-100` |
| **Estimated Weight (kg)** | What the animal weighs, as well as you can judge. Optional. | A number from 1 to 2500. Also accepted as `Weight`, `Weight (kg)` or `Last Weight`. | `380` |
| **Purchase Date** | When you bought it. | A date. | `2020-03-10` |
| **Purchase Price (ZAR)** | What you paid. | A number. `12000`, `R12 000`, `12,000` and `12000,50` all work. | `12000` |
| **Supplier** | Who you bought from. | Any text. | `Local Auction` |
| **Sale Date** | When you sold it. | A date. | `2027-06-01` |
| **Sale Price (ZAR)** | What you were paid. | A number, as for **Purchase Price (ZAR)**. | `15000` |
| **Buyer** | Who bought it. | Any text. | `Example Buyer` |

A weight adds a history entry dated today, `Estimated 380 kg (from a spreadsheet).`, and counts as an estimated weight. If the animal's latest weight is already that number, nothing is added.

Photos and other history cannot be imported from a spreadsheet.

## How matching works
The app first matches each row to an animal by its **Tag ID**, after trimming spaces and making letters capital. `ngu-001` and `NGU-001` are the same animal. When the tag is not an exact match, it may still suggest an animal for you to check. It compares rows in your file with each other in the same way.

| If the tag... | The app... |
|---|---|
| is like a tag in your herd | Suggests the same animal when the tags match once spaces, dashes and other punctuation are ignored, or one tag is the other with extra words after it (`B24 - 18` or `B24-18 ZEN` for `B24-18`). You decide. |
| is the **Other ID** of an animal, or the row's **Other ID** matches an animal | Suggests the same animal. You decide. |
| is new, but the name is one you have | Suggests the same animal if the dates of birth are no more than about two months apart, or one is empty. Anything from the first number on is ignored, so `Zen 11/24` matches `Zen`. Names with fewer than 3 letters are ignored. You decide. |
| is new | Adds a new animal. Empty cells get the standard values, such as breed `Nguni`. It starts a history with `Profile imported from a spreadsheet.` |
| already exists | Updates that animal. |
| is exactly the same on two rows | Keeps the first row and skips the second. The app tells you the line number. |

This is only a suggestion, and you decide. The app can miss a pair, so read the box. Each animal in your herd is offered only once.

**Keep only the tag in Tag ID** and put the name in **Name**. A cell like `B24-18 "ZEN"` is a different tag from `B24-18`.

## What an import keeps and what it changes
- **Keeps:** photos, history, and animals that are not in the file. Nothing is deleted.
- **Changes:** only the cells you filled in. An empty cell leaves the old value as it is.
- **Cannot clear a value.** You cannot blank out a field with an empty cell. Edit the animal in the app to clear it.
- **Does not create:** paddocks. A **Current Paddock** that does not exist is left empty (`No paddock yet`), and the row is still imported.
- **Skips a whole row** if one cell in it is wrong. The rest of the file still imports.

## If you use a CSV file
The Excel template needs none of this. A CSV file is also accepted, but Excel often changes data when it opens one:
- Open Excel first, then use **Data**, **From Text/CSV**, and set **Tag ID** and every date column to **Text**.
- Type dates as `2019-05-15`.
- Save as **CSV UTF-8**. A comma or a semicolon separator both work.

## Changing many animals at once
1. In **Data Settings**, click **Spreadsheet (Excel)**. It saves `cattleitics_herd_<date>.xlsx`.
2. Change the cells in Excel and save the file.
3. Import the file again.

Good to know:
- It lists every animal, including sold and deceased ones.
- It has the same columns as the template. The weight column holds each animal's latest weight.
- **Current Paddock** shows the paddock's name. It imports back into the same farm, and a paddock id works too.
- It does not include photos or history. Use **Full backup (JSON)** for those. See [Back up your data](backups.md).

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
- **`Weight "X" is not a weight in kilograms`** Type a number from 1 to 2500.
- **`Please choose an Excel (.xlsx), .csv or .json file.`** The file is the wrong kind.
- **`This is an old .xls file. In Excel choose File, Save As, Excel Workbook (.xlsx) and try again.`** Do as it says.
- **`This workbook is protected with a password. Remove the password in Excel, save and try again.`**
- **`This file is over 5 MB. Keep only the herd list sheet and try again.`**
- **`This is not an Excel file. Choose a file ending in .xlsx.`** The name ends in `.xlsx`, but the file is something else.
- **`This browser is too old to open Excel files. Update it, or save the sheet as CSV.`**
- **`The spreadsheet could not be imported: ...`** The words after it say why. If the save failed, check your connection and try again.
- **I imported and now have animals twice.** The app took the two copies for different animals. Open the one you want to keep and tap **Same as another animal**. See [Merge two records of one animal](../your-herd/merge-two-records.md). Next time, keep only the tag in **Tag ID**, and read the **Check before importing** box before you click **Import**.
- **Tags look different after import.** Capital letters and trimmed spaces. This is on purpose.

## Related pages
- [Back up your data](backups.md)
- [Add and edit cattle](../your-herd/add-and-edit-cattle.md)
- [Merge two records of one animal](../your-herd/merge-two-records.md)
- [Troubleshooting](../help/troubleshooting.md)
