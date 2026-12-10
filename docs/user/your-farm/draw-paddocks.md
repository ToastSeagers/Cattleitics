# Draw and edit paddocks
_Written for Cattleitics version 1.0._

## What you will do
Add a paddock to the map, draw its fence line, and later change or delete it. The app can then show which cattle graze where, and how many.

## Before you start
- You have signed in and set up your farm.
- About 5 minutes. A phone is fine. You need internet to see the satellite map.

## Steps: add a paddock
1. In the sidebar, tap **Paddock Map**. On a phone, tap **Map**.
2. Tap **Add Paddock**.
3. In **Paddock Name**, type a name, for example `Ridge Paddock`. (Some farmers say camp.) Each paddock needs its own name.
4. In **Paddock Size (Hectares)**, type the size, for example `10`. You can skip this step if you will draw the boundary. The app fills it in for you.
5. In **Veld type**, choose the kind of grazing, for example **Sweetveld** or **Sourveld**.
6. In **Paddock type (changes the icon)**, choose the look you want, for example **Riverine Field (Water Stream Icon)**.
7. In **Rest after grazing (days)**, type how long the paddock should rest, for example `45`. This is optional. See [Count grazing and rest days](grazing-and-rest-days.md).
8. Tap **Draw Boundaries**. See the next section.
9. Tap **Save Paddock**.
   ![The Add Paddock form filled in with the name Ridge Paddock, size 10, Sweetveld and Riverine Field](../images/paddock-form.jpg)

A message says `Paddock "Ridge Paddock" saved successfully.` and the paddock opens in the details below the map.

You can also type **Paddock Notes**, for example about water and fences.

## Steps: draw the boundary
1. In the Add Paddock form, tap **Draw Boundaries**. The form hides. The map shows a banner with **Finish**, **Undo point**, **Clear** and **Cancel**. On a phone the map also goes full screen.
2. Zoom the map to your paddock. Use the + and minus buttons, or pinch with two fingers. Tap **My location** to jump to where you stand. Your browser asks first.
3. Tap each corner of the paddock, going around it. A dot marks each corner.
4. Drag a dot to fix a corner that is in the wrong place. Tap **Undo point** to remove the last corner.
5. Tap **Finish**. You need at least 3 corners.
   ![The Paddock Map while drawing a boundary: gold dots, a dashed line and the size in hectares above the Finish, Undo point, Clear and Cancel buttons](../images/draw-boundary.jpg)
6. Check that **Paddock Boundaries (GPS Coordinates)** now says `Boundary saved`, with the number of points.

While you draw, the banner shows the size in hectares. When you tap **Finish**, the app writes that size into **Paddock Size (Hectares)**. You can type over it. The size is a map estimate, so it is not a surveyed figure.

Tap **Clear** to remove all dots and start again. Tap **Cancel** to go back to the form without changing the boundary.

On a phone the map first shows **Tap to use the map**. Tap it, and the map then moves when you drag it. Until then, your finger scrolls the page past the map.

## Steps: change a paddock
1. On the **Paddock Map**, tap the paddock on the map or in the **Paddock List**.
2. Tap **Edit Paddock**.
3. Change what you need. Tap **Draw Boundaries** to adjust the corners. The old corners show up as dots, ready to drag.
4. Tap **Save Paddock**.

## Steps: delete a paddock
1. Tap the paddock to select it.
2. Tap **Delete Paddock**.
3. Read the message. Tap **Delete paddock** to confirm.
4. A message says `Deleted paddock: <name>.` with an **Undo** button. Tap **Undo** within 8 seconds to put it back.

**Careful:** After 8 seconds the delete is final. Only an owner or an admin can delete a paddock.

## What happens next
The paddock appears on the map with its name. The **Paddock List** and the **Dashboard** show its size, veld type and head count. A paddock with no boundary shows **Boundary needed**. A paddock with one shows **GPS Boundary Saved**. See [Read the paddock map](reading-the-map.md).

## Common problems
- **`Please enter the paddock size as a number of hectares, for example 12 or 12.5.`** Type only a number, with or without `ha`.
- **`A paddock called "X" already exists. Please choose a different name.`** Two paddocks cannot share a name. Capital letters do not count.
- **`A paddock boundary must have at least 3 points. Tap the map to place the corners of the field.`** Tap at least three corners before **Finish**.
- **`This paddock cannot be deleted yet: N cattle are grazing in it. Move them to another paddock first.`** See [Move cattle between paddocks](move-cattle.md).
- **`This paddock cannot be deleted yet: ... sold or deceased animal ... still has this paddock on record.`** Open each animal named, tap **Edit Profile**, choose another **Current Paddock** and save. Then delete the paddock.
- **`The paddock was not deleted (it may already be gone, or only a farm owner or admin can delete paddocks).`** Ask an owner or admin to delete it.
- **The map is grey, or says `Map could not load. You may be offline.`** The satellite pictures need internet. Your paddock outlines still show. Check your connection.
- **You cannot find your farm on the map.** Tap **My location** if you are on the farm, or zoom out and then zoom in on your farm. You can set where the map opens on the setup screen when you first sign in.

## Related pages
- [Count grazing and rest days](grazing-and-rest-days.md)
- [Move cattle between paddocks](move-cattle.md)
- [Read the paddock map](reading-the-map.md)
- [Troubleshooting](../help/troubleshooting.md)
