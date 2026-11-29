# Lawgistics Malaysia

A public legal publication built around court updates: what happened in court, and why it might matter to the reader.

This repository contains the public website, the newsletter and workshop-interest capture, and a protected editorial workspace with a source-check and approval workflow and a social drafting tool.

It is separate from Lawgistics Australia and from the B2B practice operations offer.

## How it relates to lawgistics.my

The live site already has a searchable library of case summaries for lawyers at `lawgistics.my/court-updates`, and an Instagram account that tells the same stories to the public. This project is the public-facing layer between them: the Instagram stories in long form, with a newsletter and workshops.

- **Design.** The public pages use the live site's own system: the same font files (Newsreader, Instrument Sans), colour tokens, rules, buttons, form fields, header, footer and line drawings. Each story opens with a navy cover built like an Instagram post cover (court and city, hook line, light periwinkle headline), so a reader who taps a post lands on something that looks like it. Photographs are rendered in the feed's navy duotone in CSS.
- **Addresses.** Stories live at `/explained/…` so they cannot collide with the library's `/court-updates/…` addresses. `LIBRARY_URL` and `MAIN_SITE_URL` set where the links to the library and main site point.

## What is here

| Area | What it does |
| --- | --- |
| Public site | Homepage with a lead story, court updates, "Can they do that?" explainers, topic pages (only topics with published articles appear), newsletter, workshops, legal help, about, privacy, corrections, RSS, sitemap. |
| Article format | A cover in the grammar of the Instagram posts (court and city, hook line, headline), summary, what happened, what the court decided or the current stage, a labelled record (alleged / argued / found / ordered / appeal), why it matters, limits, sources, dates, corrections, a next step. |
| Editorial workspace (`/admin`) | Draft → Source checked → Reviewed → Scheduled → Published. Sources with types, automatic and manual checks, review notes, full history, corrections and updates. |
| Social drafts | For each reviewed article: Instagram carousel, Reel script, caption, newsletter paragraph. English and Bahasa Malaysia, reviewed separately. Carousel layout preview. Nothing is posted automatically. |
| Newsletter | Signup with consent, topic preferences, unsubscribe, CSV export, an edition composer. |
| Workshops | Interest registration with a willingness-to-pay question. A workshop can only show a date, price and booking form once every detail is confirmed. Bookings and payments received are recorded by hand. |
| Measurement | First-party, aggregate analytics: visits, traffic sources, returning visits, signups, workshop interest, confirmed bookings and revenue. No personal data in analytics. |

## Run it

Requires Node.js 22.13 or later. There is no build step and no required dependency.

```bash
# Preview with sample content (clearly marked, never shown outside preview mode)
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at-least-12-chars' ADMIN_NAME='Your Name' npm run demo
# then open http://localhost:3000 and http://localhost:3000/admin

# Tests
npm test
```

For a real installation, copy `.env.example` to `.env`, fill it in, and run:

```bash
npm install            # only needed for optional AI drafting
node --env-file=.env --disable-warning=ExperimentalWarning server.js
npm run seed:example   # optional: adds the worked example as a draft for you to check
```

Data lives in `DATA_DIR` (default `./data`): one SQLite database and an `uploads` folder. Host it on a server with a persistent disk and back that folder up. A serverless host with no disk will lose data.

## Rules the system enforces

- An article moves one stage at a time. Nothing skips a check.
- **Source checked** needs every required section, at least one source, and each source marked as read.
- A court update with no judgment, court release or law report behind it is flagged, and the published page tells readers it relies on secondary coverage.
- Cases that are ongoing, under appeal or of uncertain status are flagged automatically. An undecided case cannot carry a "finding" or "order" line.
- **Reviewed** needs a review note and every check resolved with a note.
- **Published** or **Scheduled** needs a named person to tick an approval statement. Scheduled articles publish at their time under that recorded approval.
- Editing the substance of a reviewed or scheduled article sends it back to Draft.
- Editing the substance of a published article needs a correction or update note, which readers see.
- Social drafts can only be generated after review. A Bahasa Malaysia draft cannot be marked reviewed while it contains untranslated text.
- A subscription is reported as successful only after it has been saved. With email configured, signups are double opt-in.
- Legal help enquiries stay closed until the recipient is named in Settings. Passing enquiries to lawyers is off by default and there is no referral-fee feature.

## Layout

```
server.js            entry point
src/app.js           request handling, static files, analytics hook
src/routes/          public and admin routes
src/views/           HTML templates (auto-escaped)
src/workflow.js      transition and workshop-confirmation rules (pure functions)
src/repo.js          database access
src/social.js        template social drafts
src/ai.js            optional Claude drafting and translation
src/analytics.js     aggregate measurement
scripts/             seed script and seed content
public/              styles, fonts (the live site's files, SIL Open Font License), house line drawings
test/                unit and end-to-end tests
docs/                workshop proposal, 30-day experiment, launch checklist
```

## Not yet connected

These need credentials or decisions and are listed in `docs/LAUNCH_CHECKLIST.md`:

- Email sending (Resend is supported; the code path is written but has not been exercised against the live service).
- AI drafting and Bahasa Malaysia translation (needs `ANTHROPIC_API_KEY`; not exercised against the live service).
- Online payment. Bookings are requests; payment is by your own link or instructions and recorded by hand.
- Instagram publishing is manual by design.
