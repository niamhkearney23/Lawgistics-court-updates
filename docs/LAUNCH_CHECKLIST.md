# What is needed before launch

The workspace dashboard shows a live "Launch readiness" list covering the technical items. This document adds the decisions and checks that only you can make.

Legal and regulatory items are flagged for you to confirm. They are prompts, not conclusions.

## Must have

### 1. Your content
The live site already has a library of case summaries at `lawgistics.my/court-updates`. Its pages say each summary was prepared from the full text of the judgment and checked against it. They name no reviewer, and nothing in this system shows whether a lawyer reviewed any of them: the library's index has no such field. This publication is the public-facing layer on top of it: the Instagram stories in long form.

- [ ] **Who checks the library.** Decide whether library summaries are reviewed by a lawyer before they go up. Say so on the library only if it is true for every summary. The Court Edit runs each library entry through the legal gate's library rules before showing it, which looks for criminal, family, children's and similar cases and for register matches. It does not check the summary itself.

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
- [ ] `SITE_EDITION` (`MY` for this site). The site schedules and publishes only articles of its own edition.
- [ ] `SESSION_SECRET` (32+ random characters), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), `ADMIN_NAME`.
- [ ] `TRUST_PROXY=1` if the host puts a proxy in front of the app, so rate limits see real addresses.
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
- [ ] Name the people who may source-check, review and approve. The system records who did each step and notes when one person did both the source check and the review. Give each person their own account (`/admin/users`, owners only). An owner manages users and settings; an editor does the editorial work. The `ADMIN_EMAIL` account is always an owner.
- [ ] A short house policy on: reporting restrictions and anonymisation (for example cases involving children, sexual offences, and family proceedings), ongoing proceedings and contempt risk, and defamation. The legal gate raises checks for these (`docs/LEGAL_GATE.md`); it cannot judge them.
- [ ] Where judgments will be obtained (the judiciary's portal, law reports you subscribe to) so that court updates rest on the decision itself.

### 7. The legal gate and the daily engine
Do these in this order. The gate is described in `docs/LEGAL_GATE.md` and the engine in `docs/ENGINE.md`. Until step 3 is done, the bulk re-checks of live articles and the engine do nothing; edits and moves of an article are checked from the start.

- [ ] **1. A lawyer account.** Add the lawyer who will review held stories (`/admin/users`), and mark them as a lawyer with a note on what you checked (for example, their practising certificate). Only a lawyer can clear a legal check or release a held judgment. With no lawyer, nothing the gate holds can move on.
- [ ] **2. Read the dry run.** Run `npm run gate:report` with the same `DATA_DIR` as the server (for example `node --env-file=.env --disable-warning=ExperimentalWarning scripts/gate-report.js`), or open `/admin/engine`. It lists what the gate would raise on every article, which live articles would come down, and which live court updates were never checked against a judgment. It changes nothing. Go through it with the lawyer.
- [ ] **3. Apply the gate.** An owner presses "Apply the legal gate to existing articles" on `/admin/engine` and ticks to confirm. Live articles with a new block, redact or lawyer finding come down then. Court updates published before this moment are listed as never checked against the judgment, each with a way to paste the judgment and check it.
- [ ] **4. Record source permissions.** For each source on `/admin/engine/sources`, write to the court or publisher and keep the answer. Record the permission with a note saying who granted it and where it is written down, and tick "AI allowed" only if AI use is allowed in writing. Every source starts as "Not recorded" or "Refused", so until this is done the engine collects nothing and judgments can only be pasted from a source an owner has allowed. The research notes on each source are starting points, not answers.
- [ ] **5. Join the court media lists.** Join the lists for every court you report on (the contacts are in `docs/ENGINE.md`; confirm each with the court), and decide who enters each suppression or non-publication notice in the restrictions register (`/admin/restrictions`) the day it arrives. Malaysia has no public register of gag orders that the research could find: ask your lawyer how such orders reach publishers.
- [ ] **6. Switch the engine on.** Set `ENGINE_EDITIONS`, `ENGINE_RUN_AT` and `SITE_EDITION`, then `ENGINE_ENABLED=1`, and restart. Watch the first runs on `/admin/engine`.

Also before relying on the gate:
- [ ] **A lawyer confirms the legal basis** of each rule. None of the statutes was read from an official site while the gate was built. `docs/LEGAL_GATE.md` lists what to confirm first, for Malaysia and for Australia.
- [ ] **The open choices** in `docs/LEGAL_GATE.md` ("Decisions for the owner"), each currently set to hold more rather than less.
- [ ] **Known bodies** (Settings, engine): public bodies and companies the gate should not treat as private people, for example acronyms. Empty by default.
- [ ] **The Australian daily court note.** It is published by its own scheduled task with no review, and it does not call this gate. Until that task calls `scripts/gate.js` and stops when told to, its notes have not passed this gate.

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

## Before introductions to lawyers are enabled
This is off by default. There is no referral-fee or fee-sharing feature in the system.
- [ ] Identify the lawyers or firms who would receive introductions, and get their agreement.
- [ ] Have the arrangement checked against the Legal Profession Act 1976 and the Bar Council's rules on touting, publicity and fee sharing, by someone qualified to advise on them. Do not assume that referral commissions or fee sharing are permitted.
- [ ] Record who verified this and what they verified in Settings. The system requires both before the option can be switched on.

## Optional
- [ ] `ANTHROPIC_API_KEY` for AI-assisted social drafts, Bahasa Malaysia translation, and the engine's scoring and drafting on sources where AI use is recorded as allowed. Run `npm install` first. Output is saved as an unreviewed draft. This path has not been run against the live service. Check that `DRAFTING_MODEL` names the model you want.
- [ ] A named Bahasa Malaysia reviewer. Without AI, Bahasa Malaysia drafts keep the article text in English, marked `[TERJEMAH]`, for a person to translate.
- [ ] A typeface licence review. The site self-hosts Libre Caslon Display, Newsreader and Hanken Grotesk under the SIL Open Font License (licences in `public/fonts/`). If you want a commercial typeface for the wordmark, replace the files and the `@font-face` rules in `public/css/site.css`.

## Later
- A payment provider integration, once a workshop has sold by link or transfer.
- Sending editions from the workspace.
- A Bahasa Malaysia version of the public site.
