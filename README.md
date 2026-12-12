# Lawgistics Malaysia

A public legal publication built around court updates: what happened in court, and why it might matter to the reader.

This repository contains the public website, the newsletter and workshop-interest capture, and a protected editorial workspace with a source-check and approval workflow, a social drafting tool, a daily engine that drafts court updates from new judgments, and a legal gate that holds anything that may be restricted until a lawyer has looked at it.

It is separate from Lawgistics Australia and from the B2B practice operations offer.

## How it relates to lawgistics.my

The live site already has a searchable library of case summaries for lawyers at `lawgistics.my/court-updates`, and an Instagram account that tells the same stories to the public. This project is the publication between them, written for the public and for lawyers: the Instagram stories in long form, The Court Edit for practitioners, a newsletter and workshops.

Lawgistics also runs a practice platform for lawyers at lawgistics.my, which refers matters to lawyers in its network and is built with a practising Kuala Lumpur litigation firm. The publication says so on its About page, keeps the platform in a block marked "Also from Lawgistics" on the For lawyers page, makes no independence promise until the publisher writes one in Settings, and will not open legal help enquiries until the recipient's connection to Lawgistics is stated.

- **Design.** An editorial identity of its own: chalk white and ink black, with an occasional electric cobalt, set in Libre Caslon Display (headlines and wordmark), Newsreader (reading text) and Hanken Grotesk (labels and interface), all self-hosted under the SIL Open Font License. A black square marks a real court update; a cobalt square marks a "Can they do that?" hypothetical. Photographs are treated by topic in CSS: black and white for work, business and scams, natural colour for property, consumers and family, and a cobalt duotone for every hypothetical. A story with no photograph gets a typographic cover. The Instagram carousel preview in the workspace uses the same type, colours, markers and covers, so a post and its article are recognisably the same publication. The existing feed uses a navy style; see `docs/LAUNCH_CHECKLIST.md`.
- **The Court Edit.** The home page and `/court-edit` list the most recent additions to the case library, read from the library's own `index.json` on the server (validated, confined to the library's address, refreshed every 30 minutes, and hidden if it cannot be read). Each line links to the library's summary.
- **Addresses.** Stories live at `/explained/…` so they cannot collide with the library's `/court-updates/…` addresses. `LIBRARY_URL` and `MAIN_SITE_URL` set where the links to the library and main site point.

## What is here

| Area | What it does |
| --- | --- |
| Public site | Front page (masthead with edition number, split-screen lead, The Brief, "Can they do that?", The Court Edit, desks, newsletter), court updates at `/explained`, explainers at `/can-they-do-that`, The Court Edit, topic desks (only topics with published articles appear), newsletter, workshops, legal help, about, privacy, corrections, RSS, sitemap. |
| Article format | A split cover (hook line, headline, summary, photograph or typographic cover with a linked credit), a case file panel, what happened, what the court decided or the current stage, a labelled record (alleged / argued / found / ordered / appeal), why it matters, limits, sources, dates, corrections, a next step. |
| Editorial workspace (`/admin`) | Draft → Source checked → Reviewed → Scheduled → Published. Sources with types, automatic and manual checks, review notes, full history, corrections and updates. |
| Daily engine (`/admin/engine`) | Once a day per edition: collects new judgments from feeds whose permission is recorded, runs the legal gate, scores them, and drafts the best few as articles that stop at Draft. People can also paste a judgment. See `docs/ENGINE.md`. |
| Legal gate | 31 rules that look for signs a story may be restricted: suppression orders, children, family, sexual offences, criminal cases, protected people, pending appeals, private names, personal details and more. It runs on judgments, articles, social drafts and library entries, and holds what it finds for a person, or for a lawyer. It finds signals; it never makes a legal conclusion. See `docs/LEGAL_GATE.md`. |
| Restrictions register and complaints | A register of suppression and non-publication orders, entered from court media lists, that the gate checks everything against. A complaints log: a court order, a suppression order or a lawyer's letter takes the article down at once. |
| Users and roles | Owners and editors, and separately lawyers, marked by an owner with a note. Only a lawyer can clear a legal check or release a held judgment. A password an owner sets is temporary: the person chooses their own at first sign-in, and lawyer status counts only from then. |
| Social drafts | For each reviewed article: Instagram carousel, Reel script, caption, newsletter paragraph. English and Bahasa Malaysia, reviewed separately. Carousel layout preview. Nothing is posted automatically. |
| For lawyers | A page for practitioners: The Court Edit, the case library, newsletter signup as a lawyer, and the practice platform in a block marked "Also from Lawgistics". Each story's case file links to its full library summary. |
| Newsletter | Signup with consent, topic preferences and an optional reader type (public, lawyer, law student, business), unsubscribe, CSV export by reader type, an edition composer that can add The Court Edit for lawyers. |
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

The daily engine and the legal gate also run from the command line (see `docs/ENGINE.md`):

```bash
npm run gate:report                 # what the legal gate would raise on every article; changes nothing
npm run engine -- --edition MY      # one engine run now; add --dry-run to change nothing
echo '{"edition":"AU",...}' | node scripts/gate.js   # the gate on JSON; exit code 2 means hold
```

For a real installation, copy `.env.example` to `.env`, fill it in, and run:

```bash
npm install            # only needed for optional AI drafting
node --env-file=.env --disable-warning=ExperimentalWarning server.js
npm run seed:example   # optional: adds the explainers drafted from the case library, as drafts for you to check
```

Data lives in `DATA_DIR` (default `./data`): one SQLite database and an `uploads` folder. An uploaded photograph is served to readers at `/media/` only while it is the photograph of an article they can see; otherwise only signed-in users can open it. Removed photographs stay in the folder. Host it on a server with a persistent disk and back that folder up. A serverless host with no disk will lose data.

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
- Legal help enquiries stay closed until the recipient, and their connection to Lawgistics, are named in Settings. Passing enquiries to lawyers is off by default, needs recorded verification, and there is no referral-fee feature.
- The legal gate runs on every judgment before it is scored or sent to AI, on every article edit and move between stages, before a scheduled article goes live, and on social drafts and library entries. A block, redact or lawyer finding is a check only a lawyer can resolve, and it takes a live article down at once.
- When the gate cannot check something, it holds the story: a rule that fails, or a judgment it has not read in full, holds it.
- A legal check that stops being detected after an edit is not deleted. It waits for a lawyer.
- The engine never publishes and never moves an article forward. Nothing it drafts goes live without a named person's approval.
- A source with no recorded permission is never collected from. A judgment goes to AI only when the owner has recorded that AI use is allowed for its source.
- An article drafted with AI says so on the page and in the RSS feed.
- This site schedules and publishes only its own edition (`SITE_EDITION`). When a lawyer gives a taken-down article a new address, the old address answers "This page has been removed" (410) and is kept out of search.
- The bulk re-checks of live articles, and the engine, wait until an owner has applied the legal gate to existing articles.

## Layout

```
server.js            entry point
src/app.js           request handling, static files, analytics hook
src/routes/          public and admin routes
src/views/           HTML templates (auto-escaped)
src/workflow.js      transition and workshop-confirmation rules (pure functions)
src/repo.js          database access, and where the gate meets the articles (syncAutoFlags)
src/gate/            the legal gate: rules with their legal basis, pure and dependency-free
src/engine/          the daily engine: sources, collection, triage, drafting, intake, release
src/registers.js     the restrictions register and the complaints log
src/users.js         users, roles and lawyers
src/social.js        template social drafts
src/ai.js            optional Claude drafting and translation
src/analytics.js     aggregate measurement
scripts/             seed script and seed content
scripts/gate.js      the legal gate on JSON from stdin, for other publishers' tasks
scripts/engine.js    one engine run (npm run engine)
scripts/gate-report.js  what the gate would raise on every article (npm run gate:report)
public/              styles, self-hosted fonts (SIL Open Font License), favicon and social image
scripts/photos/      licensed seed photographs; credits in scripts/photos/CREDITS.md
test/                unit and end-to-end tests
docs/                legal gate, engine, launch checklist, workshop proposal, 30-day experiment
```

## Not yet connected

These need credentials or decisions and are listed in `docs/LAUNCH_CHECKLIST.md`:

- Email sending (Resend is supported; the code path is written but has not been exercised against the live service).
- AI drafting and Bahasa Malaysia translation (needs `ANTHROPIC_API_KEY`; not exercised against the live service).
- Online payment. Bookings are requests; payment is by your own link or instructions and recorded by hand.
- Instagram publishing is manual by design.
- The daily engine collects nothing until an owner records a permission for a source. Every source starts as "Not recorded" or "Refused".
- No account is a lawyer until an owner marks one. Until then, nothing the gate holds can move on.
- The Lawgistics Australia daily court note does not call this gate yet, so its notes have not passed it.
