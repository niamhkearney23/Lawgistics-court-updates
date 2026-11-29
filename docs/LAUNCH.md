# Before launch: what is needed from you

This is the same list the pipeline shows at `/admin/launch` and that `npm run launch:check` prints. It lives in `src/content/launch.ts`; when you supply or confirm an item, update it there.

Nothing on this list has been guessed. Where a fact was not found in the existing site or repositories, it has been left out of the public pages rather than invented.

## Must be settled before the site goes live

1. **Registered business details.** The registered name of the business that contracts with customers and controls their data, its SSM number and its address. None appears on lawgistics.my or in any repository. They are needed in the footer, the privacy notice and every proposal.
2. **The offer.** Approve the scope in `src/content/pilot.ts`: six deliverables, the six-week timeline, what the customer must provide, and what is excluded. Once published these are commitments.
3. **The promises the site makes.** A reply within one business day. A 30-minute first call. A fixed fee quoted in writing. Confidentiality terms agreed before the review. Sessions by video call. No share of professional fees. Change any you cannot keep.
4. **The tools you will set up.** The site says set-up happens in the customer's Microsoft 365 or Google Workspace account. Confirm you can deliver in both, or narrow the wording.
5. **Who delivers the pilot.** Names, roles, verified experience and photographs, each with that person's consent. Until then the People section is not shown.
6. **Privacy notice reviewed by a Malaysian lawyer**, against the PDPA 2010 as amended: the data controller's identity, the data protection officer position, retention, and the statement that data may be held outside Malaysia.
7. **A Bahasa Malaysia privacy notice.** The notice no longer says one is available, because none exists. It is believed that the PDPA expects the notice in the national language as well as English; have the lawyer confirm. When one is published, switch on `bahasaMalaysiaNotice` in `src/content/launch.ts` and the notice will mention it.
8. **The regulatory position.** Confirm with a practitioner that marketing this service to lawyers, the "not a law firm" wording and any future testimonials from lawyers sit properly with the Legal Profession Act and Bar Council rules.
9. **What the site says about Lawgistics OS.** It states publicly that the software is in testing, has not been used on live work, has not been independently security-reviewed and is not yet available. Confirm you are content to say so.
10. **The published inboxes.** Confirm `hello@lawgistics.my` and `privacy@lawgistics.my` each reach a person.
11. **The address.** Decide where the site lives, create a new Netlify project for it, and set `SITE_URL`. It also builds the address of the share-preview image and every canonical link, so a build without it points at localhost. `npm run launch:check` warns when it is missing, and fails under `--strict`.

## Needed before the first proposal, not before launch

12. **Pricing.** The internal pricing draft is unapproved. You need an approved fee, payment terms and the service tax position. No price is published on the site.

## Worth doing

13. **Product screenshots.** Approve specific screenshots of Lawgistics OS on sample data. Until then the software is described in words, and in one illustration of the workflow on sample data that is labelled as an illustration and is not a screenshot.
14. **Client stories**, only with written permission and its date.
15. **Training, events and community activity** with real dates, for the About page.
16. **The other services listed on About** (Cloak, Court Updates, the Litigation Academy) are described as lawgistics.my described them in September 2026. Confirm each is still accurate.
17. **A phone or WhatsApp number**, if you want one published.
18. **How you hear about a new enquiry**: connect the webhook, or commit to checking the pipeline daily.
19. **Visitor analytics**: none is installed, and the privacy notice says so.

## Production configuration

Set in Netlify, never in the repository: `ADMIN_USERS`, `SESSION_SECRET`, `SITE_URL`, and optionally `ENQUIRY_WEBHOOK_URL`. `docs/HANDOVER.md` has the steps.
