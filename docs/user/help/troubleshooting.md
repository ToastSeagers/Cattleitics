# Troubleshooting: what the messages mean
_Written for Cattleitics version 1.0._

## What you will do
Find a message you saw in Cattleitics, learn what it means, and fix it. Messages are grouped by where you meet them.

## Before you start
- Have the message in front of you, or remember a few of its words.
- About 2 minutes.

## Steps
1. Find the group below that matches where you were: starting the app, signing in, a form, the map, a spreadsheet, the team or settings.
2. Look for the message. Some words change from case to case, such as a tag number. They show here as `X`, `N` or `<name>`.
3. Follow what to do.
4. If it still fails, check your internet, reload the page and try again. Your saved records are safe on the server.

## When the app starts
- **Loading your herd...** The app is fetching your records. Wait a moment. If it never ends, reload the page.
- **Cannot reach the cloud service.** Cattleitics could not connect to its online service. Check your internet. Turn off any ad blocker for this site. Tap **Retry**. Nothing has been changed.
- **Cattleitics could not start.** Something went wrong while starting. Reload the page. If it keeps happening, check your internet.
- **Could not load your farm.** Your farm could not be loaded just now. The words in brackets say why. Your records are safe. Check your internet and tap **Retry**.
- **Awaiting Farm Access.** Your account works, but you are not on a farm. This now only shows if your farm could not be set up. If the screen adds `We tried to set up a farm for you but could not`, reload the page to try again. Otherwise ask your farm's owner or admin to invite your email under **Data Settings**, **Farm Team Members**, and type the code they give you. Or sign out and create a new account with a farm name. See [Add people to your farm](../team/add-people.md).
- **You are offline.** A bar at the top shows when your phone has no signal. You can read records and record weights, treatments and notes, which are sent later. Other changes must wait for signal.
- **You are offline. Showing your records as of `<date and time>`.** You are reading the copy of your records saved on this phone. Tap **Try again** or wait for signal. See [Use Cattleitics without signal](../using-it-without-signal.md).
- **Still cannot reach the server. Your saved records are shown read-only.** You tapped **Try again** and there is still no connection. Move to where you have signal and try again.
- **Please sign in again to see and change your records.** Your sign-in has ended. Sign in again.
- **Map background needs a connection.** Your paddock outlines show, but the map picture needs signal.
- **The team list needs a connection.** Open **Data Settings** again when you have signal.
- **You are back online.** The signal is back. You can save again.
- **You are offline, so this cannot be saved.** Only weights, treatments and notes can be recorded without signal. Nothing was saved. Wait for signal, then repeat it.
- **Online service not reachable, saved in this browser only.** This note at the bottom of the sidebar means the app is running without the cloud. Do not enter records. Reload when you have signal.

## Sign in, sign up and passwords
Messages that come from the sign-in service are in English and can differ a little.

- **Sign in failed. Check your credentials.** Or **Invalid login credentials.** The email or password is wrong. Tap the eye to see what you typed. Tap **Forgot your password?** if needed.
- **Email not confirmed.** Open the email we sent when you signed up, tap the link, then sign in.
- **Passwords do not match.** The two password boxes differ. Retype them.
- **Check your email to confirm your account, then sign in.** Your account is made. Open the email and tap the link first. Your farm is created the first time you sign in.
- **Sign up failed. Please try again.** Or a message that the email is already registered. Sign in instead, or use another email.
- **Your account was created, but the farm could not be set up (...). Please sign in and try again, or contact support.** The account exists but the farm was not made. Sign in and see what the screen offers.
- **Password reset link sent! Check your email inbox.** Open the email and tap the link. Check the spam folder.
- **Failed to send reset link.** Check the email address and try again.
- **Choose a new password.** This box opens when you follow a reset link. Type the new password twice, then tap **Save new password**.
- **The password must be at least 8 characters.** Use 8 or more characters, at sign-up and when you change it.
- **The two passwords do not match.** Or **The two passwords do not match. Please type them again.** Retype both.
- **Your password has been changed.** It worked. Use the new password next time.
- **Your password was not changed. ...** The words after it say why. Try again.
- **The current password is not right.** Type the password you sign in with now. If you forgot it, sign out and tap **Forgot your password?**.
- **This link signs you in as `<email>`.** You opened a link from an email. Continue only if that is your own email address. If not, choose **Cancel**: someone may be trying to get your records onto their farm.
- **Some events are not sent yet.** You are signing out while events you recorded without signal are still on this phone. Tap **Stay signed in** and wait for signal, or they are deleted.
- **Could not change the password.** Try again, or reset it by email.
- **Account updated successfully.** Your name was saved. **Error: ...** means it was not. Try again.

## Setup screen
- **Processing file...** Wait while the spreadsheet loads.
- **Imported N animals.** The import worked. Lines under it list any rows that were skipped.
- **Successfully imported N cattle records!** A JSON backup was loaded.
- **No valid cattle records found in file.** The JSON file has no animals.
- **No animals were imported.** Every row had a problem. Read the lines under the message. See [Move from a spreadsheet](../import-export/move-from-a-spreadsheet.md).
- **Please choose an Excel (.xlsx), .csv or .json file.** The file type is wrong.
- **Nothing was imported.** You chose **Cancel** on **Check before importing**.
- **Could not import this file: ...** The file could not be read. The words after it say why.
- **Could not finish setup: ...** Setup did not complete. Check your internet and tap **Start Using Cattleitics** again.
- **Could not skip setup: ...** Same, for the **Skip for now** button.
- **Your browser will ask to share your location. It is only used to place your farm pin on this map.** You tapped **Use my current location**. Allow it when your browser asks. The pin shows as `Pin at <numbers>`.
- **Location is turned off for this site. ...**, **Could not find your location. ...** and **This browser cannot share your location. ...** Tap the map to place the pin by hand instead.

## Animal forms
- **Please enter an ear tag.** **Tag ID** is empty. Type it.
- **Cattle record with Tag ID "X" already exists! Please use a unique ear tag.** The tag is taken. Use another, or edit the existing animal.
- **Please type the breed, or pick one from the list.** You chose **Other (type it in)** and left the box empty.
- **Cattle "X" saved successfully.** It worked.
- **Could not save this animal: ...** The words after it say why. Check your internet.
- **One animal is in the herd twice.** Open the one you want to keep and tap **Same as another animal**. See [Merge two records of one animal](../your-herd/merge-two-records.md).
- **Only a farm owner or admin can merge animals.** Ask an owner or admin.
- **X is now part of Y.** The merge worked.
- **"X" or "Y" was changed or removed by someone else. Nothing was merged.** Open the animal again and check it.
- **Could not merge these animals: ...** The words after it say why.
- **"X" was changed or removed by someone else since you opened it. Nothing was saved. The latest version has been loaded, so please check it and try again.** A team member saved the same animal. Open it again and redo your change.
- **Tag "X" is already used by another animal.** You changed a tag to one that exists. Choose a different tag.
- **Animal "X" was not found.** Someone deleted it. Reload the page.
- **Discard changes?** You closed a form with unsaved changes. Tap **Keep editing** to stay, or **Discard**.
- **Delete X and all its history? ...** The app asks before it deletes an animal. Tap **Delete animal** to go on.
- **Deleted X.** The animal is deleted. Tap **Undo** within 8 seconds to put it back. If the message adds `Links to it from other animals and tasks will be cleared.`, parent links and tasks that named it are cleared too.
- **Only a farm owner or admin can delete animals.** Ask an owner or admin.
- **"X" was not deleted (it may already be gone, or only a farm owner or admin can delete animals).** Same as above, or someone else deleted it.
- **Could not delete this animal: ...** The delete failed. Reload and try again.
- **Put back.** You tapped **Undo**. The item is back.

## Photos
- **Please choose a photo (an image file).** The file is not a picture.
- **That photo is too large (over 15 MB). Please choose a smaller one.** Choose a smaller photo.
- **That file could not be read as a picture.** Or **That file could not be read.** The file is damaged. Try another.
- **Failed to process image. Try a smaller file.** Try another photo.

## Pregnancy and events
- **Could not save this event: ...** The event did not save. Check your internet and try again.
- **Event deleted.** A history event was removed. Tap **Undo** within 8 seconds to bring it back.
- **Could not move this animal: ...** The move did not save. Try again.
- **Could not delete this paddock: ...**, **Could not save this paddock: ...** The change did not save. Try again.

## Paddocks and the map
- **Please give the paddock a name.** **Paddock Name** is empty.
- **Please enter the paddock size as a number of hectares, for example 12 or 12.5.** Type a number above zero.
- **A paddock called "X" already exists. Please choose a different name.** Use another name.
- **The drawn boundary could not be read, so nothing was saved. Draw the boundary again.** Tap **Draw Boundaries** and draw again.
- **This paddock no longer exists (someone may have deleted it), so nothing was saved.** Reload the page.
- **A paddock boundary must have at least 3 points. Tap the map to place the corners of the field.** Tap three or more corners, then **Finish**.
- **Paddock "X" saved successfully.** It worked.
- **This paddock cannot be deleted yet: N cattle are grazing in it. Move them to another paddock first.** Move the animals first. See [Move cattle between paddocks](../your-farm/move-cattle.md).
- **This paddock cannot be deleted yet: N sold or deceased animals (...) still have this paddock on record. Edit them and pick another paddock before deleting this one.** Edit each animal named and choose another paddock.
- **Only a farm owner or admin can delete paddocks.** Or **The paddock was not deleted (it may already be gone, or only a farm owner or admin can delete paddocks).** Ask an owner or admin.
- **Deleted paddock: <name>.** The paddock is deleted. Tap **Undo** within 8 seconds to put it back.
- **Map could not load. You may be offline.** Or **Map could not load. You are offline, so the satellite picture is missing. Your paddock outlines still show.** Check your internet. The map comes back by itself.
- **Your browser will ask to share your location. It is only used to show where you are on this map and is not saved.** You tapped **My location**. Allow it when your browser asks.
- **Location is turned off for this site. ...** Allow location for this site in your browser settings, or move the map by hand.
- **Could not find your location. Try again in the open, or move the map by hand.** The phone could not get a position. Go outside and try again.
- **This browser cannot share your location. Move the map by hand instead.** Your browser has no location feature.
- **No paddock yet.** The animal is not in a paddock. It shows on the **Unassigned** card. Tap **Move to Paddock**.
- **Unknown paddock.** An animal's paddock was deleted. Move the animal to another paddock.
- **Boundary needed.** The paddock has no boundary yet. Tap **Edit Paddock**, then **Draw Boundaries**.

## Tasks
- **There is no animal with the tag "X". Pick an ear tag from your herd, or leave it as "All Active".** Choose a tag from the list.
- **Could not save this task: ...**, **Could not update this task: ...**, **Could not delete this task: ...** The change did not save. Try again.
- **Task completed: <title>.** The task is done. Tap **Undo** within 8 seconds if it was a mistake.
- **Deleted task: <title>.** Tap **Undo** within 8 seconds to put it back.
- **No tasks yet.** You have not added a task. Tap **Add your first task**.
- **No tasks in this group.** The filter you chose has no tasks. Tap **Show all tasks**.
- **Nothing to do right now.** All your tasks are done.

## Import and export
- **No cattle records found to export.** Or **No records found to export.** There is nothing to export yet.
- **Imported: N cattle added, N updated. ...** The import worked.
- **No animals were imported.** Every row had a problem. See [Move from a spreadsheet](../import-export/move-from-a-spreadsheet.md).
- **Line N: ...** A row was skipped or a paddock left blank. Fix that row and import again.
- **Paddock "X" is not on this farm, so the paddock was not set (use a paddock name from Paddocks, or leave it empty)** The paddock name in the file does not match. The animal is still imported, with `No paddock yet`.
- **X: the tag is already on line N, so this duplicate row was skipped and the first one kept** The same tag was in the file twice. The first row was used.
- **The spreadsheet could not be imported: ...** The words after it say why. Try again.
- **Weight "X" is not a weight in kilograms** Type a number from 1 to 2500 in that cell.
- **Please choose an Excel (.xlsx), .csv or .json file.** The file type is wrong.
- **This is an old .xls file. In Excel choose File, Save As, Excel Workbook (.xlsx) and try again.** Do as it says.
- **This workbook is protected with a password. Remove the password in Excel, save and try again.** Do as it says.
- **This file is over 5 MB. Keep only the herd list sheet and try again.** Delete the other sheets and pictures.
- **This is not an Excel file. Choose a file ending in .xlsx.** Choose your spreadsheet.
- **This browser is too old to open Excel files. Update it, or save the sheet as CSV.** Do either one.
- **Failed to read this file. Ensure it is a valid Cattleitics backup (.json).** The file is not a backup. Try another.
- **This file is not a usable backup: ... Nothing was changed.** The words after the colon say what is wrong. See [Back up your data](../import-export/backups.md).
- **Restored: N animals added, N updated, ...** The restore worked.
- **Could not restore this backup: ...** The restore stopped. Try again.

## Dosing and budget
- **Give this product a name, or clear its boxes.** A product block has numbers but no **Name**.
- **Type the dose for <name> from the label, for example 1 ml for every 50 kg.** The **Dose** box is empty or not above zero.
- **Products saved.** It worked.

## Empty screens
These are not errors. They tell you what to do next.

- **Welcome. Your herd is empty.** Add your first animal, or import a spreadsheet. A paddock is optional, so you can add animals first.
- **No animals yet.** The same, on **Cattle Herd**.
- **No animals match.** Nothing fits your search and filters. Tap **Clear search and filters**.
- **No paddocks yet.** Tap **Add a paddock**.
- **Nothing logged yet.** An animal has no history entries. Tap **Log Vet/Event**.
- **You are the only member so far. ...** You are the only person on the farm. See [Add people to your farm](../team/add-people.md).
- **Last full backup: never on this device. Download one now.** You have not made a backup on this phone or computer. See [Back up your data](../import-export/backups.md).

## Team and settings
- **Someone you invited does not see your farm.** They have not typed the invitation code yet. See [Add people to your farm](../team/add-people.md).
- **No invitation with this code was found for your email address.** The code is wrong, the invitation was cancelled or is older than 30 days, or you signed in with a different email address than the one that was invited.
- **Failed to invite member.** Try again.
- **Only a farm owner can add, change or remove owners and admins.** Ask an owner.
- **A farm must keep at least one owner.** Make someone else an owner first.
- **A membership cannot be moved to another farm or person.** Remove the person and invite them again.
- **You have reached the limit of 5 farms.** One person can own at most 5 farms.
- **Role changed.** It worked. **The role was not changed (you may not have permission).** Ask an owner.
- **The role could not be changed.** Try again.
- **Member removed.** It worked. **The member could not be removed.** Or **That member could not be removed (they may already be gone, or you may not have permission).** Ask an owner.
- **Farm name changed successfully to: <name>.** It worked. **Error saving farm name: ...** or **The farm was not updated (you may not have permission).** Try again, or ask an owner or admin.
- **Could not switch farm: ...** Check your internet and try the drop-down again.
- **Only a farm owner or admin can wipe the herd.** Ask an owner or admin.
- **There are no animals to delete.** The herd is already empty.
- **All animals and their history were deleted.** It worked. Restore from your backup if it was a mistake.
- **Could not wipe the herd: ...** Try again.

## Staff-only messages
These show only to the people who run Cattleitics and look after a farm for support: **Now viewing: <farm>**, **Could not open that farm**, **Could not leave support mode**, and a red bar at the top saying **Support mode**. You will not see them in your own farm.

## What happens next
Most problems are an internet problem. Wait for signal and try again. If something still looks wrong, note the exact words of the message and tell the person who looks after Cattleitics for you.

## Common problems
- **The page shows old records.** Reload the page.
- **A change is missing after you closed the page in a hurry.** A delete or a task tick waits 8 seconds for **Undo**. If you close the page inside those 8 seconds, the change did not happen. Do it again.
- **You cannot read the message because it vanished.** Success messages go away by themselves. Error messages stay until you tap the cross.

## Related pages
- [Questions and answers](faq.md)
- [Glossary](glossary.md)
- [Back up your data](../import-export/backups.md)
