# Record pregnancies and calvings
_Written for Cattleitics version 1.0._

## What you will do
Mark a cow or heifer as pregnant, note the expected calving date, record the pregnancy check, and record the calving. The calf can be added to your herd in the same step. You then see at a glance which cows are in calf and when calves are due.

## Before you start
- The cow or heifer is already in your herd. See [Add and edit cattle](add-and-edit-cattle.md).
- About 3 minutes.

> **Example only.** The dates, products and amounts on this page are examples to show how Cattleitics works. They are not advice. Ask your own vet for vaccination, dosing and withdrawal-period advice for your herd. For tax, contracts, brand registration or movement permits, ask a qualified adviser or the relevant authority.

Cattleitics does not work out a due date for you. Ask your vet how to work out the calving date for your herd, then type it in.

## Steps: mark a cow as pregnant
1. In **Cattle Herd**, open the cow's profile.
2. Tap **Edit Profile**.
3. Tick **Pregnant?**. Three fields appear only for a **Cow** or **Heifer**.
4. In **Insemination Method**, type how she was served, for example `AI` or the bull's tag number.
5. In **Expected Calving Date**, choose the date.
6. Tap **Save Cattle**.
   ![The Edit Cattle Record form with Pregnant? ticked and Insemination Method and Expected Calving Date filled in](../images/pregnant-form.jpg)

## Steps: record a pregnancy check
1. Open the cow's profile.
2. Tap **Log Vet/Event**.
3. In **Event Category**, choose **Pregnancy (check, calving)**. A list called **Pregnancy result** appears.
4. In **Pregnancy result**, choose one:
   - **Confirmed pregnant**: she is pregnant.
   - **Open (not pregnant)**: she is not pregnant.
   - **Calved**: she has had her calf. See the next section.
   - **Not recorded (no change)**: only add a note.
5. In **Detailed Description**, write what was found.
6. Tap **Log Event**.
   ![The Log Veterinary or Farm Event form with the Pregnancy category and the Pregnancy result list set to Confirmed pregnant](../images/event-form-pregnancy.jpg)

The app updates her **Pregnant?** setting for you. **Open** and **Calved** also clear the **Expected Calving Date**. **Confirmed pregnant** does not set a date, so edit her profile to add it.

If you choose **Not recorded (no change)**, the app looks for words in your description, such as `confirmed pregnant` or `calved`. It is safer to choose the result from the list.

## Steps: record a calving
1. Open the cow's profile and tap **Log Vet/Event**.
2. Set **Event Date** to the day the calf was born.
3. In **Event Category**, choose **Pregnancy (check, calving)**.
4. In **Pregnancy result**, choose **Calved**. A block called **The calf** appears.
5. In **Born**, choose **Alive** or **Stillborn**.
6. In **Calving**, choose **Unassisted**, **Assisted** or **Difficult, vet called**. This is optional.
7. For a live calf, fill in **Calf's ear tag**, **Sex** (**Heifer calf** or **Bull calf**), **Name** and **Birth weight (kg)**. Only the tag is needed to add the calf.
8. Tap **Log Event**.
   ![The event form with Calved chosen and the calf block filled in: Alive, Unassisted, tag DM020, Heifer calf, birth weight 34](../images/event-form-calving.jpg)

What the app does:
- **With a tag**, the calf is added to your herd in the same step. The cow is its dam. The sire is filled in when the cow's **Insemination Method** names a bull that is in your herd, by tag number or by name. The calf is born on the event date, and has the cow's breed and paddock. The birth weight becomes its first weighing.
- **Without a tag**, only the cow's history is updated. Add the calf later, as described below.
- **Stillborn**: nothing is added to the herd. The cow's history says `Calved: stillborn calf.`
- The cow is no longer marked pregnant, and her **Expected Calving Date** is cleared. A **Heifer** becomes a **Cow** by herself, for a live or a stillborn calf.

This works for one animal at a time. It is not offered when you log an event for several animals.

## Steps: add the calf yourself
Use this when you did not type a tag at the calving, or for a calf you did not record as an event.
1. Tap **Add Cattle**.
2. Type a new **Tag ID**.
3. Choose **Gender**. Choose **Calf** if you do not want to decide yet.
4. Set **Date of Birth (if known)**.
5. Choose the mother in **Dam (Mother)** and the father in **Sire (Father)**.
6. Choose **Current Paddock** and tap **Save Cattle**.

If you did not record the calving as an event, also log a **Pregnancy** event with the result **Calved**, so the mother is no longer shown as pregnant.

## What happens next
- The **Dashboard** card **Active Pregnancies** counts active cows and heifers marked pregnant. Tap it to see them in **Cattle Herd**.
- The profile's **Reproductive Log** shows **Pregnancy Status**, **Calving Due Date** and **Insemination**.
- In **Cattle Herd**, the **Pregnancy** list can show **Pregnant Only** or **Not Pregnant**.
- The calf appears under **Offsprings** on its mother's **Pedigree Links** tab.

## Common problems
- **You cannot see the Pregnant? box.** It shows only when **Gender** is **Cow** or **Heifer**.
- **The cow still shows as pregnant after calving.** Log a **Pregnancy** event with the result **Calved**, or edit her profile and untick **Pregnant?**.
- **The profile says `Not specified` for the due date.** The date was left empty. Edit the profile and fill in **Expected Calving Date**.
- **The calf stays a `Calf` for ever.** The app does not change **Gender** as the calf grows. Edit the profile when you know if it is a heifer, a steer or a bull.
- **`An animal with the tag "DM020" already exists. Give the calf a different tag.`** Calf tags must be new. Type another tag.
- **`Please type the birth weight in kilograms, for example 34.`** Birth weight must be a number up to 120.
- **The Calved result shows no calf fields.** They show only when you log an event for one animal. They are hidden for a group.

## Related pages
- [Link mothers, fathers and calves](pedigree.md)
- [Record weights and watch growth](weights-and-growth.md)
- [Keep a history of health and farm events](history-and-events.md)
- [What the Dashboard tells you](../making-it-useful/what-the-dashboard-tells-you.md)
