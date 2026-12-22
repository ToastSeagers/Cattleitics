# Keep a history of health and farm events
_Written for Cattleitics version 1.0._

## What you will do
Add dated notes to an animal: vaccinations, treatments, pregnancy checks and anything else that happened. You build a full history of each animal. It helps you and your vet later.

## Before you start
- The animal is already in your herd.
- About 2 minutes per event.

> **Example only.** The dates, products and amounts on this page are examples to show how Cattleitics works. They are not advice. Ask your own vet for vaccination, dosing and withdrawal-period advice for your herd. For tax, contracts, brand registration or movement permits, ask a qualified adviser or the relevant authority.

## Steps: log an event
1. In **Cattle Herd**, tap the animal's card.
2. Tap **Log Vet/Event**. Or tap the **Veterinary & Event Log** tab, then **Add Event**.
3. Check **Event Date**. It starts as today. Change it if the event was earlier.
4. In **Event Category**, choose one:
   - **Health (vaccination, treatment, deworming)**
   - **Weight (weighing)**
   - **Pregnancy (check, calving)**
   - **Movement (changing paddock)**
   - **Financial (Purchase, Sale, Valuation)**
   - **General / Notes**
5. In **Detailed Description**, write what happened. Include the product name, amount and batch number if you have them. For example: `Example vaccine, 2 ml, batch 123.`
6. Check **Performer / Operator**. It starts with your name. Change it if the vet or a worker did the job.
7. Tap **Log Event**.
   ![The Log Veterinary or Farm Event form with the Health category and an example description](../images/event-form.jpg)

Some categories add extra fields:
- **Health** adds an optional **Medicine given** block with **Medicine or product**, **Dose** and **Withdrawal (days)**. If you name a medicine, **Detailed Description** becomes optional. See [Record a treatment and its withdrawal period](treatments-and-withdrawal.md).
- **Weight (weighing)** adds **Weight (kg)**. See [Record weights and watch growth](weights-and-growth.md).
- **Pregnancy** adds a **Pregnancy result** list. Choosing **Calved** adds **The calf**. See [Record pregnancies and calvings](pregnancy-and-calving.md).

## Steps: log one event for several animals
Use this for a job done to a group, such as dipping, vaccinating or deworming.

1. In **Cattle Herd**, use the filters to find the group. On a phone, tap **Filters** first.
2. Tap **Select several**, then tap each animal's card to tick it. Or tap **Select all shown** in the bar at the bottom.
3. Tap **Log event**. The form says `Logging for 3 animals. Each one gets this entry in its history.`
4. Fill in the date, the category and the description, as for one animal.
5. Tap **Log Event**.
6. Tap **Done** when you have finished.

Every ticked animal gets the same entry. The **Weight (weighing)** category and the calf fields are not offered for a group. To weigh a group, tap **Weigh** instead of **Log event**. Saving needs a connection. If some animals could not be saved, the message names their tags and they stay ticked so you can try again.

## Steps: read an animal's history
1. Open the animal's profile.
2. Tap the **Veterinary & Event Log** tab.

The newest event is at the top. Each shows the date, category, description and `Recorded by`. If an animal has no entries, the tab says `Nothing logged yet`.

## Entries the app adds for you
- **Registration.** `Cattle profile initial registration.` when you add an animal. It is filed under **General**, or under **Financial** if you gave a purchase price or date.
- **Moves.** `Relocated from ... to ... Reason: ...` when you use **Confirm Move**. See [Move cattle between paddocks](../your-farm/move-cattle.md).
- **Completed tasks.** `Completed task: ...` when you tick a task that is set for one animal. See [Use the Task Board](../tasks/the-task-board.md).
- **Sales, deaths and missing animals.** `Sold to J. Smith for R9 500.`, `Died. Cause: Snake bite.` or `Went missing. What happened: Strayed.` when you save a new status. See [Record a death or a missing animal](deaths-and-losses.md).
- **Merges.** `Merged with <tag> (<name>), the same animal.` when you use **Same as another animal**. See [Merge two records of one animal](merge-two-records.md).
- **Imports.** `Profile imported from a spreadsheet.` for animals that a spreadsheet created, Excel or CSV. Older entries read `Profile imported via CSV spreadsheet.` A weight in the file adds `Estimated 380 kg (from a spreadsheet).`

## What happens next
The new event shows at the top of the log. If you used **Pregnancy** with a result, the animal's pregnancy status changes too.

## Common problems
- **You made a mistake in an event.** You cannot edit an event, but you can delete it. Tap **Delete event** under it. A message says `Event deleted.` with an **Undo** button. Tap **Undo** within 8 seconds to bring it back. In the cloud, only owners and admins see **Delete event**. A member can add a new event that corrects it instead, for example `Correction: the vaccination on 5 December was for DEMO-002.`
- **The event is missing.** Check **Event Date**. The log is sorted by date, so an old date sits further down.
- **`Could not save this event: ...`** Something stopped the save. Check your connection and try again. See [Troubleshooting](../help/troubleshooting.md).

## Related pages
- [Plan vaccinations and dipping](../tasks/plan-vaccinations-and-dipping.md)
- [Record pregnancies and calvings](pregnancy-and-calving.md)
- [Record weights and watch growth](weights-and-growth.md)
- [Record a treatment and its withdrawal period](treatments-and-withdrawal.md)
- [Move cattle between paddocks](../your-farm/move-cattle.md)
