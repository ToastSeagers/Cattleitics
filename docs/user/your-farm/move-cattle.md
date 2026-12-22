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
5. **Date moved** starts as today. Change it if the move happened earlier, so the grazing and rest days count from the right day.
6. In **Reason for move**, type why. It starts as `Paddock rotation`.
7. Tap **Confirm Move**.
   ![The Move to another paddock form with House Paddock chosen, Date moved filled in and the reason Fresh grazing](../images/move-form.jpg)

## Steps: from the map
1. In the sidebar, tap **Paddock Map**. On a phone, tap **Map**.
2. Tap the paddock the animal is in. Animals with no paddock are on the **Unassigned** card.
3. Under **Animals Currently Grazing Here:**, tap the animal.
4. Tap **Move to Paddock** and carry on from step 4 above.

## Steps: move several animals at once
1. In the sidebar, tap **Cattle Herd**. On a phone, tap **Herd**.
2. To find the group, use the filters. For example, choose a paddock in the paddock filter. The choices are **All Paddocks**, each paddock and **No paddock yet**. On a phone, tap **Filters** first.
3. Under the filters you see a count, for example `37 animals`. Tap **Select several**.
4. Tap each animal's card to tick it. A gold tick shows on the card. Tap it again to untick. While you are selecting, tapping a card does not open the profile.
5. To tick every animal in the list, tap **Select all shown (37)** in the bar at the bottom. It becomes **Clear selection** once everything is ticked.
6. Tap **Move**. The form says `Moving: 3 animals`.
7. Choose the paddock. Add a reason if you like. Tap **Confirm Move**.
8. Tap **Done** when you have finished.

The same bar has other buttons for the ticked animals: **Log event**, **Weigh** and **Status**. See [Record weights and watch growth](../your-herd/weights-and-growth.md).

Each animal gets its own move entry in its history. An animal that is already in that paddock is left alone, and the message tells you. For example: `Moved 2 animals to House Paddock. 1 animal was already there.`

Tap **Done**, tap **Stop selecting**, or leave the **Cattle Herd** screen to stop selecting. Saving needs a connection, like everything else. If some animals could not be saved, the message names their tags and they stay ticked so you can try again.

## What happens next
- The animal's **Location** changes. The head counts on the **Dashboard**, the **Paddock Map** and the **Paddock List** change too.
- A **Move** entry appears on the **Veterinary & Event Log** tab. For example: `Relocated from House Paddock to River Paddock. Reason: Fresh grazing.` It carries today's date and your name.

## Good to know
- To move a whole group in one go, see "Steps: move several animals at once" above.
- The move is dated today. You cannot choose another date.
- The app does not stop you moving an animal to the paddock it is already in. That would log a move that did not happen.
- Only **Active** animals count in paddock head counts.

- The app counts grazing and rest days for each paddock from the moves you record here. See [Count grazing and rest days](grazing-and-rest-days.md).

## Common problems
- **The animal shows `No paddock yet`.** It was added without a paddock. Use **Move to Paddock** to give it one.
- **The paddock you want is not in the list.** Add it first. See [Draw and edit paddocks](draw-paddocks.md).
- **`Could not move this animal: ...`** The save failed. Check your connection and try again.
- **`You are offline, so this cannot be saved. Try again when the connection is back.`** Wait for signal, then repeat the move.
- **`... was changed or removed by someone else since you opened it.`** A team member changed the animal at the same time. Open it again and repeat the move.

## Related pages
- [Count grazing and rest days](grazing-and-rest-days.md)
- [Read the paddock map](reading-the-map.md)
- [Record a death or a missing animal](../your-herd/deaths-and-losses.md)
- [Keep a history of health and farm events](../your-herd/history-and-events.md)
- [Troubleshooting](../help/troubleshooting.md)
