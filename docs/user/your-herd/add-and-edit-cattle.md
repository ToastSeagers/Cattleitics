# Add and edit cattle
_Written for Cattleitics version 1.0._

## What you will do
Create a record for an animal, change it later, find animals in your herd, and delete a record made by mistake. One record per animal gives you a clear picture of the whole herd.

## Before you start
- You have signed in. A paddock is not needed yet, but it helps. See [Draw and edit paddocks](../your-farm/draw-paddocks.md).
- About 3 minutes per animal.

## Steps: add an animal
1. Tap **Add Cattle** at the top of any screen.
2. In **Tag ID**, type the ear tag or brand number, for example `DEMO-001`.
3. If the animal has a second number, type it in **Other ID**. This is optional. In **Name**, type a name if you use one.
4. Choose **Breed** and **Gender**. If your breed is not in the list, choose **Other (type it in)** and type it.
5. Fill in **Date of Birth (if known)** if you know it.
6. Choose **Current Paddock (optional)** and **Status**. The first option is **No paddock yet**. Leave it if you have not drawn the paddock.
7. Add a photo if you like. See [Add a photo](photos.md).
8. Tap **Save Cattle**.
   ![The Add Cattle Record form with Cattle Portrait, Tag ID, Other ID, Name, Breed and Gender](../images/add-cattle-form.jpg)

A message says `Cattle "DEMO-001" saved successfully.` The animal shows in **Cattle Herd**.

## Steps: change an animal
1. In the sidebar, tap **Cattle Herd**. On a phone, tap **Herd**.
2. Tap the animal's card. The profile opens.
3. Tap **Edit Profile**.
4. Change what you need.
5. Tap **Save Cattle**.

## Steps: find animals
1. In **Cattle Herd**, type in the search box. It looks at **Tag ID**, **Other ID**, name and breed.
2. On a phone, tap **Filters** to show the drop-down lists.
3. Narrow the list by breed, gender, pregnancy, status or paddock. The list starts on **Status: Active**.
4. Choose **Status: All** to see sold, deceased and missing animals too. If nothing fits, the screen says `No animals match`. Tap **Clear search and filters**.

## Steps: delete an animal
1. Open the animal's profile.
2. Tap **Delete Cattle**.
3. The app asks you to confirm. Tap **Delete animal**.
4. A message says `Deleted DEMO-001.` with an **Undo** button. Tap **Undo** within 8 seconds to put the animal back.

**Careful:** After 8 seconds the delete is final, and it removes the animal's whole history. If the animal was sold, died or went missing, do not delete it. Set **Status** to **Sold**, **Deceased** or **Missing** instead. See [Record buying and selling](buying-and-selling.md) and [Record a death or a missing animal](deaths-and-losses.md).

## Field guide
| Field | What to put | Notes |
|---|---|---|
| **Tag ID** | Ear tag or brand number | Required. Each animal needs its own. The app trims spaces and makes letters capital, so `demo-001` is saved as `DEMO-001`. |
| **Other ID** | A second number, such as a birth number or old tag | Optional. Use it when one animal has two numbers. It shows on the profile under **Cattle Biography**, and the herd search finds it. |
| **Name** | A name | Optional. |
| **Breed** | Choose from the list | Required. |
| **Gender** | **Cow**, **Bull**, **Heifer**, **Steer** or **Calf** | Required. A heifer is a young female that has not calved yet. A steer is a castrated male. |
| **Date of Birth (if known)** | A date | Cannot be in the future. The app works out the age from it. |
| **Current Paddock (optional)** | One of your paddocks, or **No paddock yet** | Optional. An animal with no paddock shows `No paddock yet` and sits on the **Unassigned** card on the **Dashboard** and **Paddock Map**. Move it into a paddock later. See [Move cattle between paddocks](../your-farm/move-cattle.md). |
| **Status** | **Active**, **Sold**, **Deceased** or **Missing** | Required. Only **Active** animals count on the Dashboard and the map. **Deceased** and **Missing** show extra fields. See [Record a death or a missing animal](deaths-and-losses.md). |
| **Pregnant?**, **Insemination Method**, **Expected Calving Date** | See [Record pregnancies and calvings](pregnancy-and-calving.md) | Show for **Cow** and **Heifer** only. |
| **Purchase Date**, **Purchase Price (R)**, **Bought from**, **Sale Date**, **Sale Price (R)**, **Sold to** | See [Record buying and selling](buying-and-selling.md) | The sale fields show when **Status** is **Sold**. |
| **Dam (Mother)**, **Sire (Father)** | See [Link mothers, fathers and calves](pedigree.md) | Optional. |

## What happens next
- The animal shows in **Cattle Herd**, on the **Dashboard** counts, and in its paddock on the **Paddock Map**. With no paddock, it shows on the **Unassigned** card.
- A new record starts its history with one entry, `Cattle profile initial registration.` It is filed under **General**, or under **Financial** if you gave a purchase price or date. See [Keep a history of health and farm events](history-and-events.md).

## Common problems
- **The animal shows `No paddock yet`.** You left **Current Paddock (optional)** empty. Open the animal and tap **Move to Paddock** when you are ready.
- **`Cattle record with Tag ID "X" already exists!`** Another animal already has that tag. Use a different tag, or open that animal and edit it.
- **You changed a tag and want the history kept.** Edit the animal and change **Tag ID**. The history, photo, family links and tasks follow the new tag.
- **`"X" was changed or removed by someone else since you opened it. Nothing was saved.`** A team member saved the animal while you were editing. The latest version is now loaded. Check it, then make your change again.
- **You tapped the close button and the app asked `Discard changes?`** You typed something that is not saved. Tap **Keep editing** to go back, or **Discard** to lose it.
- **`Only a farm owner or admin can delete animals.`** Members can add and edit animals but cannot delete them. Ask an owner or admin. See [Add people to your farm](../team/add-people.md).
- **The age says `Unknown`.** There is no date of birth, or it is not a real date.
- **One animal is in the herd twice.** Do not delete either copy. See [Merge two records of one animal](merge-two-records.md).

## Related pages
- [Merge two records of one animal](merge-two-records.md)
- [Add a photo](photos.md)
- [Link mothers, fathers and calves](pedigree.md)
- [Move from a spreadsheet](../import-export/move-from-a-spreadsheet.md)
- [Troubleshooting](../help/troubleshooting.md)
