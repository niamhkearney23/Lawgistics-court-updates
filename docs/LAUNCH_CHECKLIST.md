# What is needed before launch

The workspace dashboard shows a live "Launch readiness" list covering the technical items. This document adds the decisions and checks that only you can make.

Legal and regulatory items are flagged for you to confirm. They are prompts, not conclusions.

## Must have

### 1. Your content
The live site already has a library of case summaries at `lawgistics.my/court-updates`, each checked against the judgment and reviewed by a named lawyer. This publication is the public-facing layer on top of it: the Instagram stories in long form.

- [ ] **Explainers drafted from your library.** Four explainers were drafted from decisions in the library, using only what each library page says. Each was corrected by a sceptical checker and then passed an independent check against that page; the PERKESO explainer failed its first check, was corrected, and passed two further checks. The verdicts are kept in `scripts/library-explainers.json`. They are still drafts written by software. `npm run seed:example` adds them to the workspace as drafts with open checks. A person must read each against the judgment, put a named author on it, and approve it before it is published.
- [ ] **The cases behind your Instagram posts.** The posts visible on the feed (the car park theft appeal, the AirAsia pilot, MYAirline, the hospital meal award, the cloned car, the contractor refund) are not in the library, so I could not source them. To publish those as explainers, enter each as a draft with its judgment or other source.
- [ ] **Photographs.** The site applies the treatment for each topic automatically: black and white for work, business and scams, natural colour for property, consumers and family, cobalt duotone for every "Can they do that?". The seed uses eight Wikimedia Commons photographs (CC0, CC BY 2.0, CC BY-SA 3.0 and 4.0), listed with links in `scripts/photos/CREDITS.md`. They are illustrative, and their captions say so when they sit beside a real case. Check each licence on its Commons page before launch. For lead stories, commission or take your own: Malaysian streets, buildings and interiors, with no identifiable people, logos or court interiors. Each picture needs alt text, a credit, a licence note and, for Creative Commons pictures, a source link. Stories without a photograph get a typographic cover.
- [ ] **"In the news: the legal side".** The feed carries this series as well as court updates. The site has two article types at present: court updates and "Can they do that?". Say whether this series should be a third type.
- [ ] **Sample "Can they do that?" explainers.** The four hypotheticals are placeholders for preview. They have not been legally reviewed. Rewrite or verify them before entering them as real drafts.

### 1a. Two audiences, and the platform beside them
The publication is written for the public and for lawyers. Lawgistics also runs a practice platform for lawyers at lawgistics.my, which refers matters to lawyers in its network and is built with a practising litigation firm.
- [ ] **Write the independence statement** (Settings → Independence statement). It appears word for word on the About and For lawyers pages. Until it is written, those pages make no promise about independence. Typical content: that Lawgistics does not accept payment for coverage, and that whether a lawyer or firm works with the platform has no bearing on what is reported. Write only what is true and will stay true.
- [ ] **Check the About page disclosure.** It says the platform refers matters to lawyers in its network and that Lawgistics is built with a practising litigation firm named on lawgistics.my. Decide whether to name the firm on this site as well.
- [ ] **Coverage of platform lawyers.** Decide how you will handle a story about a case where a lawyer or firm on the platform acted. A short disclosure line on the article is the usual approach.
- [ ] **Lawyers as subscribers.** Subscribers can say they are reading as a lawyer. The newsletter workspace can add The Court Edit to an edition and export lawyers separately. Decide whether lawyers get a separate edition, and how often, before promising one anywhere.
- [ ] **Promotion of the platform.** The For lawyers page links to lawgistics.my in a block marked "Also from Lawgistics". Keep platform promotion off the public explainers and the legal help page, and check that anything addressed to lawyers is consistent with the Bar's rules on publicity.

### 1b. Where this sits beside the live site
- [ ] **Address.** The library owns `lawgistics.my/court-updates/…`. To avoid colliding with it, stories here live at `/explained/…` and hypotheticals at `/can-they-do-that/…`. Decide whether this runs on a subdomain (for example `read.lawgistics.my`) or under paths of the main domain.
- [ ] **Hosting.** The live site is a static site with form handling by its host. This publication needs a Node.js server with a persistent disk for its database (subscribers, drafts, workflow history), so it cannot be deployed the same way. See Hosting below.
- [ ] **Links both ways.** This site links to the library from its header, footer and About page (`LIBRARY_URL`). Add a link from the library and from the Instagram bio to this site once it is live. The bio currently points to the library.
- [ ] **The Instagram feed.** The site now has its own identity (chalk, ink and cobalt; Libre Caslon Display and Hanken Grotesk), and the carousel preview in the workspace uses it. The current feed uses navy and periwinkle covers. For a post and its article to be recognisably the same publication, decide when the feed switches to the new covers. Until it does, a reader tapping through from a navy post lands on a chalk-and-ink page.
- [ ] **One newsletter list.** If the live site already collects email addresses anywhere, decide whether those lists are merged, and on what consent.

### 2. Who publishes
- [ ] Legal name of the publishing entity (Settings → Publisher).
- [ ] A public contact email for corrections and personal data requests.
- [ ] Whether Lawgistics Malaysia is, or is connected to, a law firm or a practising advocate and solicitor. This changes several items below.

### 3. Hosting
- [ ] A Node.js 22.13+ host with a **persistent disk** for `DATA_DIR`. A serverless or static host will not keep data.
- [ ] The public domain, with HTTPS. Set `SITE_URL`.
- [ ] `SESSION_SECRET` (32+ random characters), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), `ADMIN_NAME`.
- [ ] `TRUST_PROXY` set to the number of proxies in front of the app: `1` for a host's own proxy, `2` if a CDN such as Cloudflare sits in front of that. Rate limits use it to tell readers apart. After the first deploy, sign in and read the dashboard's launch list: it says if the number looks wrong.
- [ ] A backup of the data folder, at least daily.
- [ ] `DEMO_MODE` unset. The server refuses to start in production with it on.

### 4. Email
- [ ] An account with an email provider. Resend is wired in: set `MAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM`.
- [ ] The sending domain verified with the provider (SPF, DKIM, DMARC).
- [ ] One real test: subscribe with your own address and confirm the email arrives and the link works. This code path has not been run against the live service.
- [ ] How editions are sent. The workspace composes the edition and exports the list; sending is done in your provider. The provider must add an unsubscribe link to every email. Each exported row includes that subscriber's own unsubscribe link.

Without email configured the site still works: signups are saved straight away (single opt-in) and no confirmation is sent.

### 5. Privacy
- [ ] Have the privacy notice at `/privacy` reviewed against the Personal Data Protection Act 2010 as amended, including whether the notice must also be provided in Bahasa Malaysia, and whether a data protection officer or breach-notification duty applies to you.
- [ ] Confirm the retention periods stated in the notice (currently twelve months for workshop interest and closed enquiries) and who will carry out the deletions. Deletion is manual, from the workspace.
- [ ] Confirm where the hosting and email providers store data, and that this is covered in the notice.

### 6. Editorial safeguards
- [ ] Name the people who may source-check, review and approve. The system records who did each step and notes when one person did both the source check and the review. There is one editor account at present; add accounts before more than one person uses it (see "Later").
- [ ] A short house policy on: reporting restrictions and anonymisation (for example cases involving children, sexual offences, and family proceedings), ongoing proceedings and contempt risk, and defamation. The system raises checks for these; it cannot judge them.
- [ ] Where judgments will be obtained (the judiciary's portal, law reports you subscribe to) so that court updates rest on the decision itself.

## Before any workshop is advertised
- [ ] A presenter who has agreed in writing.
- [ ] Scope, date, time, platform or venue, capacity and price.
- [ ] Refund and cancellation terms.
- [ ] How payment is taken: a payment provider link, or bank transfer instructions. No checkout exists in this build.
- [ ] Which entity is the seller, and the tax treatment, confirmed with your accountant.
- [ ] If the presenter is a practising lawyer: that a paid public session and its promotion are consistent with the publicity and conduct rules that apply to them.

The workspace will not let a workshop be confirmed until the presenter, scope, date, duration, price, delivery details, capacity and payment method are filled in.

## Before legal help enquiries are opened
- [ ] Decide who receives enquiries, and write the sentence readers will see (Settings → "Who receives an enquiry"). Say whether the recipient is a law firm.
- [ ] Decide what happens to an enquiry and how quickly someone replies.
- [ ] Write how the recipient is connected to Lawgistics (Settings → "Connection to Lawgistics"). The form stays closed until this is filled in. Lawgistics also runs a practice platform that refers matters to lawyers in its network, so say plainly whether an enquiry could reach one of those lawyers, and whether any fee or referral arrangement exists. If there is no connection, say so.

## Before the scam first aid page goes public
The page is at `/scam-help` (English) and `/bantuan-scam` (Bahasa Malaysia). Beside each is a short about-and-privacy page, at `/scam-help/about` and `/bantuan-scam/tentang`, which says who publishes the page, how it is checked and what it records. It is part of the same text and the same sign-off. Until a sign-off is recorded, all of these addresses answer "page not found" and nothing on the site links to them. The text, its sources and the points to settle are in `src/scamhelp.js`, and the workspace shows all three under Scam help.

- [ ] **A reviewing lawyer.** Name the lawyer who will read every line of the English text against its sources. Their name, and what they are, appear on the page.
- [ ] **A Bahasa Malaysia checker.** The Bahasa Malaysia text was written by software. A fluent reader must check every line against the English, and their name appears on the page. Each language is signed off on its own, so English can go public first.
- [ ] **Open every source.** None of the source pages could be opened from the build environment, so each line rests on a search summary of its source. Confirm that each source says what the line says.
- [ ] **Settle the open points.** The workspace lists them under "Check before sign-off". The main ones:
  - Whether a call to 997 now counts as a police report. Ministers said so in July 2025 and March 2026. NFCC and bank pages reportedly still tell people to report at a station within 24 hours. The page tells readers to ask the 997 officer, and to go to a station if unsure. Rewrite that step once the rule is confirmed.
  - The hours of 997. Official pages reportedly give 8am to 8pm, and ministers have said 24 hours. The page states no hours.
  - The lines under "What to say" to the bank. They were drafted for this page and are not an official script.
  - Which support line to name under "If this has shaken you", and whether each service agrees to be listed.
  - Contact details for the ombudsman and the legal aid bodies, which the page names without an address.
- [ ] **Change the text in `src/scamhelp.js`, not in the workspace.** Every change gives a new text version, and that language stays down until the new version is signed off. A change to the English also takes the Bahasa Malaysia page down, because the Bahasa Malaysia was checked against the English: it needs checking against the new English and a sign-off of its own. Remove a point from `REVIEW_NOTES` once it is settled.
- [ ] **Redraw the share picture before the sign-off, if the headline changed.** The picture shown when the link is shared carries the label, the headline, the call button and the name under the number. After changing any of those, run `node scripts/scam-share-cards.mjs` (it needs Playwright on the machine that runs it). It redraws only the pictures whose words changed. The picture is part of the text version, and the workspace shows it to whoever signs off. Redrawing a picture after a sign-off takes that language down until it is signed off again.
- [ ] **Keep the lawyer's approval.** An editor records the sign-off by typing the lawyer's name, and the system records which editor did so and when. That is a record, not proof of identity. Keep the lawyer's written approval, such as an email, for each text version. Record the sign-off on the day the lawyer approves: the page shows the day of the record as the date it was last checked, and the 90 days run from it.
- [ ] **Who is the publisher.** The page says "Published by Lawgistics Malaysia". Confirm that is right for this service, or name the firm.
- [ ] **What the about-and-privacy page says about Lawgistics.** Under "Who publishes it" it tells readers that Lawgistics is also a business, that it provides services to lawyers and refers legal matters to lawyers in its network, and that it is built with a law firm in Kuala Lumpur. It also says nobody named on the page has paid to be listed. These are statements the publisher makes about itself. Confirm each one, and decide with the lawyer whether to keep the paragraph. The text is in `src/scamhelp.js` under `site`.
- [ ] **Professional rules.** A lawyer is named on a public page as having checked general information. Confirm with them that this is consistent with the publicity rules that apply to them.
- [ ] **Privacy notice.** Once the page is public, the notice gains a paragraph about the page's counts, and a link to the page's own account of what it records. Have the two read together: they must say the same thing. Decide whether the notice needs a Bahasa Malaysia version now that there is a Bahasa Malaysia page.
- [ ] **What the host keeps.** The page tells readers that their internet address stays in the server's memory for at most 15 minutes and is never written to our records, and that the hosting company "may keep technical logs of its own". The first part is true of this application. Ask the host what its logs keep and for how long, and put that in the text in place of "may keep".
- [ ] **Where it runs.** The page is part of this application, so it needs the host in section 3. It cannot be placed on the static lawgistics.my site as it stands.
- [ ] **An address of its own (optional).** To show the page at, say, `help.lawgistics.my`: point that name at this application with HTTPS, set `SCAM_HELP_URL=https://help.lawgistics.my` and restart. The proxy in front of the app must pass the name in the `Host` header through unchanged, because that name is how the app tells the two addresses apart. Do it before the first sign-off if you can, while nothing is public. Then check:
  - the dashboard's launch list shows "Scam first aid has its own address" as done;
  - `https://help.lawgistics.my/about` and `https://help.lawgistics.my/admin` both say "page not found";
  - once a language is signed off, `/scam-help` on the main site lands on the help address, and the page there has no link back to the publication.

  The README says what else changes. If you later remove the setting, remove the name too, or the whole publication will answer at it.
- [ ] **Who rechecks it.** The dashboard lists a recheck as "To do" 90 days after a sign-off. The page stays up meanwhile and shows the date it was last checked. To take a page down at once, use "Withdraw the sign-off" and give the reason.
- [ ] **Partner links.** To see how many readers a partner sends, list a short name for the partner in the workspace under Scam help, then give them the link shown there, for example `/scam-help?utm_source=legal-aid-kl`. With an address of its own, the workspace shows the links with that address. Use the organisation's name, never a person's. A tag that is not on the list is not stored, so nothing typed into a link can identify a reader.
- [ ] **Being found.** The title and the description a search engine shows are part of the signed text, so the lawyer sees them. The page also hands search engines and AI assistants its steps, the 997 number, its sources, the lawyer's name and the date of the check in labelled form, built from the signed text. Nothing needs switching on. After the first sign-off:
  - Google Search Console: a domain property for `lawgistics.my` covers the help address too. Submit `https://help.lawgistics.my/sitemap.xml`, or this site's own `/sitemap.xml` if the page stays on the main site.
  - Bing Webmaster Tools: add the address and submit the same sitemap. Copilot and some other assistants search Bing's index.
  - If a CDN sits in front of the app, check that it does not block AI crawlers. Some do unless told otherwise.
  - A new address starts with no standing in search. Ask each partner who hands out the link to put it on their own site, and link to the page from lawgistics.my.

What the counts mean: opens are counted on the server. The page sets no cookie, so an open cannot be told from a visit: the dashboard shows scam first aid opens as a figure of their own, outside its visits and page views. A tap on the call button is counted only when the reader's browser runs scripts, so some calls are missed. A tap opens the phone's dialler; the site cannot know whether the call was made. A script could also add to the numbers. Read them as a rough guide.

## Before introductions to lawyers are enabled
This is off by default. There is no referral-fee or fee-sharing feature in the system.
- [ ] Identify the lawyers or firms who would receive introductions, and get their agreement.
- [ ] Have the arrangement checked against the Legal Profession Act 1976 and the Bar Council's rules on touting, publicity and fee sharing, by someone qualified to advise on them. Do not assume that referral commissions or fee sharing are permitted.
- [ ] Record who verified this and what they verified in Settings. The system requires both before the option can be switched on.

## Optional
- [ ] `ANTHROPIC_API_KEY` for AI-assisted social drafts and Bahasa Malaysia translation. Run `npm install` first. Output is saved as an unreviewed draft. This path has not been run against the live service.
- [ ] A named Bahasa Malaysia reviewer. Without AI, Bahasa Malaysia drafts keep the article text in English, marked `[TERJEMAH]`, for a person to translate.
- [ ] A typeface licence review. The site self-hosts Libre Caslon Display, Newsreader and Hanken Grotesk under the SIL Open Font License (licences in `public/fonts/`). If you want a commercial typeface for the wordmark, replace the files and the `@font-face` rules in `public/css/site.css`.

## Later
- Individual accounts and roles for several editors.
- A payment provider integration, once a workshop has sold by link or transfer.
- Sending editions from the workspace.
- A Bahasa Malaysia version of the public site.
