# What is needed before launch

The workspace dashboard shows a live "Launch readiness" list covering the technical items. This document adds the decisions and checks that only you can make.

Legal and regulatory items are flagged for you to confirm. They are prompts, not conclusions.

## Must have

### 1. Your content
- [ ] **Your existing court updates.** The Instagram feed shows the posts (for example the car park theft appeal, the AirAsia pilot dismissal, the MYAirline investors case, the hospital meal award, the contractor refund, the cloned car, the work laptop appeal). Only the cover lines are visible in a screenshot. To enter each one as an article I need its caption or script and the source: the judgment, the court's release, or the report it was written from. Each then goes through source check, review and approval like any other article.
- [ ] **Original photographs.** The site renders any uploaded photograph in the feed's navy duotone automatically. Upload the original pictures used on the posts, without text, with a credit and licence note for each. Until then the preview uses low-resolution crops taken from the feed screenshot as placeholders; they are not in the repository.
- [ ] **"In the news: the legal side".** The feed carries this series as well as court updates. The site has two article types at present: court updates and "Can they do that?". Say whether this series should be a third type.
- [ ] **The existing page at lawgistics.my/court-updates.** The bio already links there. Court updates on this site live at `/court-updates`, so the link keeps working if this site takes over that address. Confirm whether it replaces the existing page or sits alongside it.
- [ ] **The worked example.** `npm run seed:example` adds a draft about *PJD Regency Sdn Bhd v Tribunal Tuntutan Pembeli Rumah* (Federal Court, 2021). It was written from search summaries of secondary commentary. The judgment was not read and the commentary pages could not be opened. Before it is published: obtain the judgment, add it as a source, check every statement against it, check for later developments, and put a named author on it. The draft carries these as open checks. Once your own posts are entered, it can simply be deleted.
- [ ] **Sample explainers.** The four "Can they do that?" samples are placeholders for design preview. They have not been legally reviewed. Rewrite or verify them before entering them as real drafts.

### 2. Who publishes
- [ ] Legal name of the publishing entity (Settings → Publisher).
- [ ] A public contact email for corrections and personal data requests.
- [ ] Whether Lawgistics Malaysia is, or is connected to, a law firm or a practising advocate and solicitor. This changes several items below.

### 3. Hosting
- [ ] A Node.js 22.13+ host with a **persistent disk** for `DATA_DIR`. A serverless or static host will not keep data.
- [ ] The public domain, with HTTPS. Set `SITE_URL`.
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
- [ ] Confirm the statement on the page that Lawgistics is not paid for introductions is true and will stay true.

## Before introductions to lawyers are enabled
This is off by default. There is no referral-fee or fee-sharing feature in the system.
- [ ] Identify the lawyers or firms who would receive introductions, and get their agreement.
- [ ] Have the arrangement checked against the Legal Profession Act 1976 and the Bar Council's rules on touting, publicity and fee sharing, by someone qualified to advise on them. Do not assume that referral commissions or fee sharing are permitted.
- [ ] Record who verified this and what they verified in Settings. The system requires both before the option can be switched on.

## Optional
- [ ] `ANTHROPIC_API_KEY` for AI-assisted social drafts and Bahasa Malaysia translation. Run `npm install` first. Output is saved as an unreviewed draft. This path has not been run against the live service.
- [ ] A named Bahasa Malaysia reviewer. Without AI, Bahasa Malaysia drafts keep the article text in English, marked `[TERJEMAH]`, for a person to translate.
- [ ] Photography you own or have licensed. The design works without images. Each image needs alt text, a credit and a licence note before the article can pass the source check.
- [ ] Brand files: the logo, the exact typefaces used on the posts and their licences, and the colour values. The site's colours were sampled from a screenshot of the feed and its typefaces are the closest open-licence matches; with the originals they can be made exact.

## Later
- Individual accounts and roles for several editors.
- A payment provider integration, once a workshop has sold by link or transfer.
- Sending editions from the workspace.
- A Bahasa Malaysia version of the public site.
