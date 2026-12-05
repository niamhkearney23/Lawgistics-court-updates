# Lawgistics Malaysia

A public legal publication built around court updates: what happened in court, and why it might matter to the reader.

This repository contains the public website, the newsletter and workshop-interest capture, and a protected editorial workspace with a source-check and approval workflow and a social drafting tool.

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
| Social drafts | For each reviewed article: Instagram carousel, Reel script, caption, newsletter paragraph. English and Bahasa Malaysia, reviewed separately. Carousel layout preview. Nothing is posted automatically. |
| For lawyers | A page for practitioners: The Court Edit, the case library, newsletter signup as a lawyer, and the practice platform in a block marked "Also from Lawgistics". Each story's case file links to its full library summary. |
| Newsletter | Signup with consent, topic preferences and an optional reader type (public, lawyer, law student, business), unsubscribe, CSV export by reader type, an edition composer that can add The Court Edit for lawyers. |
| Workshops | Interest registration with a willingness-to-pay question. A workshop can only show a date, price and booking form once every detail is confirmed. Bookings and payments received are recorded by hand. |
| Measurement | First-party, aggregate analytics: visits, traffic sources, returning visits, signups, workshop interest, confirmed bookings and revenue. No personal data in analytics. |
| Scam first aid | One page for a person who has just been scammed, at `/scam-help` (English) and `/bantuan-scam` (Bahasa Malaysia), with the short addresses `/scam` and `/kena-scam`. It gives the first steps: call 997, what to say to the bank, the police report, what evidence to keep, a warning about people who offer to recover the money, and where free help is. It uses no AI, has no form to fill in, takes no personal details, sets no cookie and carries no links to the newsletter, the platform or any lawyer. Beside each page is a short one that says who publishes it, how it is checked and what it records (`/scam-help/about`, `/bantuan-scam/tentang`). Each language stays hidden until a named lawyer signs off its exact text in the workspace under Scam help. The pages can have a web address of their own, such as `help.example.my`; see "Scam first aid at an address of its own" below. A shared link shows its own picture with the headline and the number. The picture is served only while the page is public, and its address carries the text version, so a page signed off again with new words gets a new picture. Stories about scams carry a one-line link to the page in each language that is public. |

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
npm run seed:example   # optional: adds the explainers drafted from the case library, as drafts for you to check
```

Data lives in `DATA_DIR` (default `./data`): one SQLite database and an `uploads` folder. Host it on a server with a persistent disk and back that folder up. A serverless host with no disk will lose data.

## Scam first aid at an address of its own

By default the scam first aid page is part of this site, at `/scam-help`. It can instead have its own address, for example `https://help.example.my`. It is still this one application and this one database. There is no second deployment.

1. Point the name at this application, with HTTPS.
2. Set `SCAM_HELP_URL=https://help.example.my` and restart. The server refuses to start if the address is not `https://` in production, has anything after the host, or is on the same name as `SITE_URL`. The same name on another port is refused too: a browser sends a name's cookies to every port of it, so the workspace's sign-in cookie would reach the page that tells readers it has none.
3. Make sure the proxy in front of the app passes the name in the `Host` header through unchanged. The app tells the two addresses apart by the name in that header and nothing else. It never reads `X-Forwarded-Host`, which a reader's own software can set. A port added to the name does no harm: the help name shows these pages only, on whatever port a request arrives. Sign in and read the dashboard's launch list: it says if the name is being changed.

Do this before the first sign-off if you can. Nothing is public then, so nothing can break while the name and the setting are out of step.

What changes with the setting:

- The help address answers with the scam first aid pages, their about-and-privacy pages, their share pictures, and a `robots.txt` and `sitemap.xml` of its own. Its bare address leads to the page. Every other address there is "page not found": no story, no newsletter, no uploaded picture, no workspace.
- On the main site, `/scam-help`, `/bantuan-scam`, the short addresses and the about pages redirect to the help address, and keep any tag on the link. The main site holds no second copy. Links to the page from stories, the footer, the legal help page and the privacy notice point to the help address.
- The pages at the help address carry no link to the publication. The about-and-privacy page names the publisher in words.
- The workspace stays on the main site, and shows the preview as the page will look at its own address. An editor is not signed in at the help address, so an editor's own opens of the page there are counted like any reader's.
- A page at one address cannot post a form to the other. The workspace takes nothing from the help address, and the help address takes its counts from its own pages only.
- The text version does not depend on the setting, so a sign-off stands whichever way the page is served.

To put the page back on the main site, unset `SCAM_HELP_URL` and remove the name. If the name is left pointing at the app without the setting, the whole publication answers at it.

## How the scam first aid page is found

Nothing here needs switching on. A signed-off page carries all of it, and a draft or a preview carries none of it and asks not to be indexed.

- **Title and description.** The title a search engine shows names the country and the number ("Scammed in Malaysia? Call 997. What to do in the first hour"), so the answer is in the search result itself. The page's first sentence does the same, because an answer engine may quote it on its own. Both are part of the signed text (`seoTitle`, `description` and `intro` in `src/scamhelp.js`).
- **Headings.** One main heading, then one heading for each step in order, with "Step 1" inside the heading. Search engines build a list of steps from these.
- **Labelled data (schema.org).** The page hands search engines and AI assistants the same content in a form they read without guessing: the four steps with all they say, the number to call and who answers it, every source, the lawyer who checked the page and the date. It is built from the signed text and the sign-off record, and a test fails if a line of it is not on the page. Google no longer draws a special result from how-to or question-and-answer data, so expect no change in how the result looks. The data is there so that the page is read correctly.
- **Two languages.** When both are public, each page names the other for search engines and for chat apps. When one is taken down, the other stops mentioning it.
- **The site's name.** With an address of its own, the page tells search engines that the site at that address is called Lawgistics Malaysia. A search engine reads a site's name from the page its front door leads to, and the front door leads to this page.
- **Addresses.** One address for each page, a `sitemap.xml` dated by the sign-off, and a `robots.txt` that lets every crawler in, AI crawlers included. `/SCAM` or `/Scam-Help`, as a poster may print it, is sent to the address as written.

Left out on purpose: an `llms.txt` file, because Google says it does not use one and a large study of server logs found such files are almost never fetched; question-and-answer markup, because the page has no question-and-answer section to match it; ratings and reviews, because there are none.

After the first sign-off:

1. In Google Search Console, a domain property for the main domain covers the help address as well. A URL-prefix property does not: add the help address as a property of its own. Submit its `sitemap.xml`.
2. Add it to Bing Webmaster Tools and submit the same sitemap. Bing's index is what Copilot and some other assistants search.
3. If a CDN sits in front of the app, check that it does not block AI crawlers. Some do unless told otherwise, and an assistant that cannot read the page answers from somewhere else.
4. A new address starts with no standing in search. Links build it. The links from this publication are made for you. Ask each partner who hands out the link to put it on their own site, and link to it from lawgistics.my.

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
- The scam first aid page is public only while a named lawyer's sign-off of its exact text stands. A sign-off covers one text version. Change a word of the page and that language comes down until the new text is signed off.
- A text version covers everything the public sees under the sign-off: every word, number and address on the page, the line shown with stories about scams, and the share picture. Redraw the picture and that language comes down too. The workspace shows the lawyer all three.
- English and Bahasa Malaysia are signed off separately. Bahasa Malaysia also needs the name of the person who checked it against the English, and its version covers the English it was checked against: correct the English and the Bahasa Malaysia page comes down as well, until it has been checked against the new English and signed off again. A page offers the other language only while that language is public too.
- The names recorded with a sign-off are shown to readers, so they cannot hold a web address, an email address or a telephone number.
- The page shows who checked it and when. After 90 days it stays up with that date, and the dashboard lists the recheck as work to do. Withdrawing a sign-off needs a reason and takes the page down at once.
- The about-and-privacy page is part of the text version. Change a word of it and that language comes down, like the page. It is public exactly when its page is, and opening it is not counted.
- What search engines are handed about a scam first aid page in labelled form is built from the signed text and the sign-off record, and nothing else. A draft has none.
- The scam first aid pages set no cookie, and take no notice of the one the rest of the site sets. An open is counted as a view and never as a visit, and the dashboard shows those opens as a figure of their own, outside its visits and page views.
- A reader's internet address is used only to limit automated traffic. It is held in memory, never written to the database, and gone within 15 minutes of that reader's last counted request. The page's privacy text states that figure, and a test holds the limiter to it.
- Where a reader came from is kept as the name of the site only, for example `www.google.com`, never the page or the search.
- The page counts opens, taps on the call button and yes or no answers, as totals. It records nothing about the reader. A tag on a link to the page (`?utm_source=...`) is stored only if an editor has listed it as a partner name in the workspace, and a partner name is lower-case words and hyphens with no digits, so nothing typed into a link can identify a person. The campaign and medium tags are never read on this page.
- After a reader answers "Did this page help?", the address carries the minute of the answer for a moment. The page's script removes it, and after a few minutes the address is the ordinary page again, so a link copied from the address bar never opens on "Thank you" for someone else.
- A count that cannot be saved never shows this reader an error.

## Layout

```
server.js            entry point
src/app.js           request handling, static files, analytics hook
src/routes/          public and admin routes, and the scam first aid routes for whichever address the page lives at
src/views/           HTML templates (auto-escaped)
src/workflow.js      transition and workshop-confirmation rules (pure functions)
src/repo.js          database access
src/scamhelp.js      the scam first aid page: its text in both languages, its sources, and points for the reviewing lawyer
src/cards/           share pictures for the scam first aid page, drawn by scripts/scam-share-cards.mjs
src/social.js        template social drafts
src/ai.js            optional Claude drafting and translation
src/analytics.js     aggregate measurement
scripts/             seed script and seed content
public/              styles, self-hosted fonts (SIL Open Font License), favicon and social image
scripts/photos/      licensed seed photographs; credits in scripts/photos/CREDITS.md
test/                unit and end-to-end tests; preview mode, the separate scam first aid address, and the two together each run in a process of their own
docs/                workshop proposal, 30-day experiment, launch checklist
```

## Not yet connected

These need credentials or decisions and are listed in `docs/LAUNCH_CHECKLIST.md`:

- Email sending (Resend is supported; the code path is written but has not been exercised against the live service).
- AI drafting and Bahasa Malaysia translation (needs `ANTHROPIC_API_KEY`; not exercised against the live service).
- Online payment. Bookings are requests; payment is by your own link or instructions and recorded by hand.
- Instagram publishing is manual by design.
- The scam first aid page. Its text is a draft written by software. Its sources were found by web search and could not be opened from the build environment. A lawyer must read every line against the sources before it is signed off; the open points are listed in the workspace under Scam help.
