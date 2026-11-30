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

Unless you connect the notification (see "Not connected" below), nothing tells you a new enquiry has arrived. Checking the pipeline daily is the process. The confirmation page tells the visitor that no confirmation email is sent, so your reply is the only follow-up they will get. Deciding how you hear about new enquiries is a blocking item on the launch checklist.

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

## Search engines: the release gate

While any item under "Before the site goes live" on the launch checklist is open, every public page carries a `noindex, nofollow` tag and `robots.txt` disallows the whole site. This keeps a preview or a staging copy from turning up in search results before the facts, the legal review and the notices are in place. The build is not blocked, and the sitemap is still published. When the last of those items is done the same code lets the pages be indexed, with no other change (`src/app/release.ts`). `npm run launch:check -- --strict` is the command that fails while one is open, if you want it in a deploy check.

The pipeline and the form's confirmation page are always kept out of search, whichever way the gate is.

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
- The page for lawyers about to open their own practice (`/start`): `src/content/start.ts`. It is built from `pilot.ts` and `proof.ts`, and a content test fails if any "what you keep" line stops matching the offer, or if a product is shown with a status other than the one About gives it.
- The launch checklist and what is still unconfirmed: `src/content/launch.ts`, shown at `/admin/launch`. After a change run `npm run launch:doc` to refresh `docs/LAUNCH.md`; a test fails if the two disagree.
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

## Known limits

Things that are true of the site today and that you should know about rather than discover.

- **Staff pages are sent three font preload hints they do not need.** The public site's three font files are preloaded on public pages. The 404 page shares the root layout with the pipeline, and Next.js writes one file per content hash and merges small style chunks, so the pipeline pages also receive a preload hint for those three files (about 100 KB, cached after the first visit). Nothing is drawn with them there and no font leaves for another host. Removing it means giving the pipeline its own root layout, which in turn needs Next.js's experimental `globalNotFound`; it was judged not worth that for a page used by staff.
- **The home page pins its "problem" section only when script runs,** on a window large enough to hold it, and only with motion allowed. Everywhere else, and without JavaScript, the section is a plain, complete page. A window just under the size limit gets the plain version; that is intended.
- **If the script bundle fails to load,** a window that qualifies for the pinned section shows its organised end state for about one screen of scrolling before the page continues.
- **Court Updates is described under the Lawgistics brand.** The site shows it as available, with the owner's own caveat that its notes are AI-drafted and pending lawyer verification. Whether a legal-update product belongs under a process-and-operations brand is your decision, and is not made on the site's behalf.
- **Forced-colours (Windows high contrast) and text zoom up to 200%** are checked on the public pages. Firefox and Safari have not been tested; the browser tests run in Chromium.
- **The share image** (what a link looks like in WhatsApp or LinkedIn) has been rendered and checked at thumbnail size, but a real preview can only be confirmed once the site is deployed at its own address.

## Where the internal documents are

The pricing draft, discovery call guide, proposal and scope-of-work templates, outreach drafts, interview questions and the 30-day plan were delivered to you as separate files. They are not in this repository because it is public.
