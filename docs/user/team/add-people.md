# Add people to your farm
_Written for Cattleitics version 1.0._

## What you will do
Give family or workers access to your farm's records, and choose what each person may do. Everyone sees the same herd, so records are not kept in several places.

## Before you start
- You are an owner or an admin of the farm. Members do not see the team section.
- You know the person's email address. They do not need a Cattleitics account yet: you can invite them first and they join when they sign up (free) at **cattle.seagers.co.za**. Tell them to use exactly the email address you invited, and to leave **Farm name (optional)** empty at sign-up if they are only joining your farm.
- About 2 minutes.

## What each role can do
| | Member | Admin | Owner |
|---|---|---|---|
| See the herd, paddocks, map and tasks | Yes | Yes | Yes |
| Add and edit cattle, paddocks, tasks and settings | Yes | Yes | Yes |
| Delete cattle, paddocks and history events (**Delete event**) | No | Yes | Yes |
| Delete all herd data | No | Yes | Yes |
| Add or remove members | No | Yes | Yes |
| Add, change or remove admins and owners | No | No | Yes |

A farm always keeps at least one owner. The last owner cannot be removed or changed to another role.

The app asks the database to enforce these rules, so a member cannot get round them by tricking the screen.

## Steps: add a person
1. In the sidebar, tap **Data Settings**. On a phone, tap **More**, then **Data Settings**.
2. Find the **Farm Team Members** card.
3. Under **Invite a Member**, type their email in the email box.
4. Choose their role. If you are an admin, only **Member** is on offer. An owner can also choose **Admin** or **Owner**.
5. Tap **Invite**.
   <!-- screenshot: the Invite a Member section with an example email and role -->

If the person already has an account, a green message says `Successfully added <email> as <role>! They'll see this farm next time they log in.` They appear in the list above.

If the person has no account yet, a green message says an invitation is saved. Their email appears under **Invited, waiting for them to sign up**. The app does not send them an email, so tell them yourself: ask them to sign up at **cattle.seagers.co.za** with exactly that email address and to confirm it. They join your farm as a **Member** the first time they sign in. An owner can change their role after that.

## Steps: cancel an invitation
1. In **Farm Team Members**, find the email under **Invited, waiting for them to sign up**.
2. Tap the red cross next to it.

A message says `Invitation cancelled.`

## Steps: change a role
1. In **Farm Team Members**, find the person.
2. Choose a new role in the list next to their name. Only an owner sees this list.

A message says `Role changed.`

## Steps: remove a person
1. In **Farm Team Members**, tap the red cross next to their name.
2. Tap **Remove** to confirm.

A message says `Member removed.` Their access stops. Records they added stay on the farm.

## What happens next
The person signs in and sees your farm. If they belong to more than one farm, a drop-down in the sidebar lets them switch. It shows each farm with their role.

## Common problems
- **You invited someone, they signed up, but they do not see your farm.** They probably signed up with a different email address, or have not confirmed it yet. Check the address under **Invited, waiting for them to sign up**. Cancel it and invite the address they really used.
- **`<email> has already been invited to this farm.`** The invitation is already waiting. Nothing more to do.
- **You cannot see Farm Team Members.** Only owners and admins can. Ask an owner.
- **`Only a farm owner can add owners and admins.` or `Only a farm owner can add, change or remove owners and admins`.** You are an admin. Ask an owner to do it.
- **`A farm must keep at least one owner`.** Make someone else an owner first.
- **There is no list or cross next to your own name, or next to the only owner.** You cannot remove yourself or the last owner.
- **You see a short code instead of a name.** The person has not set a name in **My Account**. Ask them to open **Data Settings** and fill in **Your Name**.
- **The person sees `Awaiting Farm Access` after signing in.** They are not on a farm yet, or their own farm could not be set up. Check that you invited the email address they signed up with.
- **The person signed up with a farm name by mistake.** They now have their own farm too. They can still use yours. They switch farms with the drop-down in the sidebar.

## Related pages
- [Troubleshooting](../help/troubleshooting.md)
- [Questions and answers](../help/faq.md)
- [Your data and privacy](../about/your-data-and-privacy.md)
