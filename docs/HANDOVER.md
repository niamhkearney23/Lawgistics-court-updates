# Handover: running enquiries and proposals

This is the working guide for whoever looks after the pipeline. It assumes no technical background beyond being able to follow the set-up steps once.

## The journey in one paragraph

A lawyer reads the site and presses **Discuss your practice**. They fill in a short form. Their enquiry is saved in the database and appears in the pipeline at `/admin` as a **New enquiry**. You reply by hand, hold a discovery call, send a proposal by hand, and move the enquiry along the stages as it progresses. When money actually arrives you record it as **confirmed revenue**, which is kept apart from the value you proposed.

Enquiries that reach you any other way (a referral, a conversation at an event, someone you already know) go in by hand with **Add enquiry**, so everything is in one place.

## Every day (five minutes)

1. Open `/admin` and sign in.
2. Read **Needs attention** at the top: anything overdue, due today, or with no next action planned.
3. Open each new enquiry. Decide whether it fits (the criteria are in the discovery call guide in your internal documents). Either move it to **Qualified** and set a next action with a date, or move it to **Closed / Not proceeding** with the reason.
4. Reply to every new enquiry within the time the site promises (currently one business day).

Unless you connect the optional notification (see "Not connected" below), nothing tells you a new enquiry has arrived. Checking the pipeline daily is the process.

## The stages

| Stage | It means | Move it on when |
| --- | --- | --- |
| New enquiry | Arrived, not yet looked at | You have read it and decided |
| Qualified | Right kind of practice, a real problem, plausible timing | A discovery call is booked |
| Discovery | A discovery conversation is booked or has happened | You have sent a written proposal |
| Proposal | A proposal has been sent | They accept in writing |
| Pilot agreed | Scope and fee agreed in writing | Work starts |
| Active | The pilot is being delivered | The written review has been delivered |
| Completed | Finished and reviewed with the firm | |
| Closed / Not proceeding | Not going ahead | Always record why. The reasons are what you learn from |

Use **Move to (next stage)** for the normal step forward, or pick any stage from the list. If you move something by mistake, move it back and tick **This fixes a mis-click**, so the mistake is not counted in the measures.

## Working an enquiry

On the enquiry's page:

- **What they told us** is exactly what they submitted, with the consent they gave and when.
- **Working details**: who owns it, the next action and its date, and the fees you intend to propose. Always leave a next action with a date on anything that is still open.
- **Notes and history**: write a note after every call or email. The history also records every stage move and change automatically, with who did it.
- **Drafts**: press **Create from template** to get a follow-up email or a proposal filled in from the enquiry. Edit it there. Instructions in `[SQUARE BRACKETS IN CAPITALS]` are for you to replace, and the page counts how many are left. **Nothing is ever sent from the pipeline.** Copy the text into your own email, or use the proposal's print view to save a PDF and attach it.

### Proposed value and confirmed revenue are different things

- The **proposed** pilot fee and monthly support fee live in Working details. They are what you have offered. They are never counted as revenue.
- **Confirmed revenue** is recorded only when money has actually been received: the date, the amount, what it was for and your invoice reference. You have to tick a box to confirm it has arrived.
- A mistaken entry is **voided**, not deleted. It stays visible, struck through, with who voided it and why, and stops counting.

The pipeline page shows them as three separate figures: open proposals, agreed fees, and confirmed revenue received. They are never added together.

## The measures

At the top of the pipeline:

- **Discovery conversations**: enquiries that got as far as Discovery, whatever happened next.
- **Proposals sent**: enquiries that were sent a proposal.
- **Pilots agreed** and **Paid pilots**: agreed in writing, and with a pilot fee actually received.

These are the measures of whether the offer is working. Treat any revenue forecast as an assumption until these numbers support it.

## Export

**Export** gives two CSV files that open in Excel: all enquiries, and all confirmed revenue entries. They contain personal data. Keep them where you keep other client-confidential material, and do not email them around.

## Looking after people's data

- **Deletion or access requests** arrive at the privacy address shown on the site. To delete someone, open their enquiry, go to **Delete this enquiry**, type the reference and confirm. It removes the enquiry, its notes and its drafts. It is refused while confirmed revenue is recorded against it, because that is a financial record you need to keep.
- **Retention**: the privacy notice promises that enquiries which go nowhere are deleted within 24 months. The pipeline lists any that are past that age. Delete them when it does.
- **Spam** can be deleted the same way.
- Sessions last 12 hours. Sign out on a shared computer.

## First-time set-up on Netlify

1. In Netlify, create a **new project** from this repository. Do not connect it to the existing `lawgistics-court-updates` project: that would replace the site it serves.
2. On your own computer, in this folder, run `npm install` and then `npm run admin:user`. Answer the questions. It prints two lines: `ADMIN_USERS=...` and `SESSION_SECRET=...`.
3. In Netlify: Project configuration > Environment variables. Add `ADMIN_USERS`, `SESSION_SECRET` and `SITE_URL` (the address the site will live at), each scoped to **Builds** and **Functions**. Mark the first two as secret.
4. Deploy. Netlify creates the database and its tables on the first deploy. If the very first production deploy fails with a database permission error, deploy a preview first, then production.
5. Visit `/admin`, sign in, and open **Launch checklist**. "This deployment" should show the database, sign-in and session secret as configured.
6. Submit one test enquiry through the public form, confirm it appears in the pipeline, then delete it.

To add a colleague later, run `npm run admin:user` again, paste the current `ADMIN_USERS` value when asked, set the new value in Netlify and redeploy. To remove someone, delete their entry from the list. To sign everyone out at once, change `SESSION_SECRET`.

Use a long passphrase. There is no "forgot password" link: a new password means running `npm run admin:user` again.

## Not connected

These were left unconnected on purpose, because they need accounts or decisions that are yours to make:

| Thing | State | To connect it |
| --- | --- | --- |
| New-enquiry notification | Not connected | Create an incoming webhook in Teams or Slack (or an automation tool) and set `ENQUIRY_WEBHOOK_URL`. The message contains the reference and a link, never the person's details |
| Sending email | Deliberately absent | Follow-ups and proposals are sent by you, from your own email |
| Calendar booking | Not connected | The follow-up draft offers times by hand. Add a booking link to the draft template if you adopt one |
| Visitor analytics | None installed | The privacy notice says there is none. Update the notice before adding any |
| Single sign-on | Not built | Sign-in is by email and passphrase. Microsoft 365 sign-in could replace it later |
| Product screenshots | Awaiting your approval | See the launch checklist |

## Changing the wording

- The offer: `src/content/pilot.ts`. The offer page and the proposal draft both read it.
- The home page's own words (the plan of a practice, the problem section, service areas, the illustration of the software's workflow): `src/content/home.ts`. A content test keeps its pilot facts aligned with `pilot.ts`.
- The launch checklist and what is still unconfirmed: `src/content/launch.ts`, shown at `/admin/launch`.
- The draft templates: `src/content/templates.ts`.
- Contact details, the reply promise, registered business details: `src/content/site.ts`.
- What the site says about Lawgistics OS: `src/content/os.ts`. Read the rules at the top of that file first.
- People, client stories, events: `src/content/proof.ts`.
- The privacy notice: `src/content/privacy.ts`. Have changes reviewed.

After any change run `npm run verify`, which typechecks, lints, runs every test and builds.

## If something goes wrong

- **The form says it could not save.** The database is unreachable. Nothing was lost and the visitor was told to email instead. Check Netlify's status and the function logs.
- **Sign-in says it is not set up.** `ADMIN_USERS` or `SESSION_SECRET` is missing or malformed in Netlify, or the site was not redeployed after setting them.
- **"Too many attempts."** Sign-in allows eight tries in fifteen minutes. Wait.
- **"This enquiry was changed by someone else."** Two people edited the same enquiry. Reload and repeat your change.

## Where the internal documents are

The pricing draft, discovery call guide, proposal and scope-of-work templates, outreach drafts, interview questions and the 30-day plan were delivered to you as separate files. They are not in this repository because it is public.
