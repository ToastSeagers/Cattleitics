# Record pregnancies and calvings
_Written for Cattleitics version 1.0._

## What you will do
Mark a cow or heifer as pregnant, note the expected calving date, record the pregnancy check, and add the calf when it is born. You then see at a glance which cows are in calf and when calves are due.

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
3. In **Event Category**, choose **Pregnancy (Diagnostic, Calving)**. A list called **Pregnancy result** appears.
4. In **Pregnancy result**, choose one:
   - **Confirmed pregnant**: she is pregnant.
   - **Open (not pregnant)**: she is not pregnant.
   - **Calved**: she has had her calf.
   - **Not recorded (no change)**: only add a note.
5. In **Detailed Description**, write what was found.
6. Tap **Log Event**.
   ![The Log Veterinary or Farm Event form with the Pregnancy category and the Pregnancy result list set to Confirmed pregnant](../images/event-form-pregnancy.jpg)

The app updates her **Pregnant?** setting for you. **Open** and **Calved** also clear the **Expected Calving Date**. **Confirmed pregnant** does not set a date, so edit her profile to add it.

If you choose **Not recorded (no change)**, the app looks for words in your description, such as `confirmed pregnant` or `calved`. It is safer to choose the result from the list.

## Steps: add the calf
1. Tap **Add Cattle**.
2. Type a new **Tag ID**.
3. Choose **Gender**. Choose **Calf** if you do not want to decide yet.
4. Set **Date of Birth (if known)**.
5. Choose the mother in **Dam (Mother)** and the father in **Sire (Father)**.
6. Choose **Current Paddock** and tap **Save Cattle**.

Also record the mother's calving with a **Pregnancy** event and the result **Calved**, so she is no longer shown as pregnant.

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

## Related pages
- [Link mothers, fathers and calves](pedigree.md)
- [Keep a history of health and farm events](history-and-events.md)
- [What the Dashboard tells you](../making-it-useful/what-the-dashboard-tells-you.md)
