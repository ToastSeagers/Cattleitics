# Move cattle between paddocks
_Written for Cattleitics version 1.0._

## What you will do
Record that an animal moved to another paddock. The app updates the map and head counts, and writes the move into the animal's history. Over time you can see where each animal has been.

## Before you start
- You have at least one paddock. See [Draw and edit paddocks](draw-paddocks.md). An animal with no paddock yet can be moved into its first one.
- The animal is in your herd.
- About 1 minute per animal.

## Steps: from the herd
1. In the sidebar, tap **Cattle Herd**. On a phone, tap **Herd**.
2. Tap the animal's card.
3. Tap **Move to Paddock**.
4. In **Move to**, choose the new paddock. The first option, **Choose a paddock**, is only a reminder. Choose a real paddock.
5. In **Reason for move**, type why. It starts as `Paddock rotation`.
6. Tap **Confirm Move**.
   <!-- screenshot: the Move to another paddock form -->

## Steps: from the map
1. In the sidebar, tap **Paddock Map**. On a phone, tap **Map**.
2. Tap the paddock the animal is in. Animals with no paddock are on the **Unassigned** card.
3. Under **Animals Currently Grazing Here:**, tap the animal.
4. Tap **Move to Paddock** and carry on from step 4 above.

## What happens next
- The animal's **Location** changes. The head counts on the **Dashboard**, the **Paddock Map** and the **Paddock List** change too.
- A **Move** entry appears on the **Veterinary & Event Log** tab. For example: `Relocated from House Paddock to River Paddock. Reason: Fresh grazing.` It carries today's date and your name.

## Good to know
- You move one animal at a time. There is no way yet to move a whole group in one go.
- The move is dated today. You cannot choose another date.
- The app does not stop you moving an animal to the paddock it is already in. That would log a move that did not happen.
- Only **Active** animals count in paddock head counts.

## Common problems
- **The animal shows `No paddock yet`.** It was added without a paddock. Use **Move to Paddock** to give it one.
- **The paddock you want is not in the list.** Add it first. See [Draw and edit paddocks](draw-paddocks.md).
- **`Could not move this animal: ...`** The save failed. Check your connection and try again.
- **`You are offline, so this cannot be saved. Try again when the connection is back.`** Wait for signal, then repeat the move.
- **`... was changed or removed by someone else since you opened it.`** A team member changed the animal at the same time. Open it again and repeat the move.

## Related pages
- [Read the paddock map](reading-the-map.md)
- [Keep a history of health and farm events](../your-herd/history-and-events.md)
- [Troubleshooting](../help/troubleshooting.md)
