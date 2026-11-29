/**
 * Starting text for the two drafts the pipeline can prepare: a follow-up email and a pilot proposal.
 *
 * {{double braces}} are filled from the enquiry. [SQUARE BRACKETS IN CAPITALS] are for a person to complete:
 * a draft should not be used while any remain. Nothing is ever sent from the pipeline; you copy the text
 * into your own email or document.
 *
 * Edit the wording here to change every future draft. Drafts already saved against an enquiry are not changed.
 */

export const followUpTemplate = {
  subject: "Your enquiry to Lawgistics ({{reference}})",
  body: `Dear {{name}},

Thank you for getting in touch about {{firmName}}.

You told us:

"{{mainProblem}}"

[IN ONE OR TWO SENTENCES, SAY WHAT STOOD OUT TO YOU IN THEIR OWN WORDS. DO NOT PARAPHRASE THE WHOLE MESSAGE BACK.]

I would like to arrange a {{firstCallLength}} call to understand how enquiries reach you today and whether the Practice Operations Pilot is the right fit. Would either of these suit you?

- [DAY, DATE, TIME]
- [DAY, DATE, TIME]

There is nothing to prepare. It would help if you could tell me, before or during the call:

- roughly how many new enquiries you receive in a typical month;
- who currently records them and who opens the file;
- {{toolsLine}}

If the pilot is not right for you, I will say so on the call.

Kind regards,

{{senderName}}
Lawgistics
{{contactEmail}}`,
} as const;

export const proposalTemplate = {
  subject: "Proposal: Practice Operations Pilot for {{firmName}}",
  body: `# Proposal: Practice Operations Pilot

Prepared for: {{name}}, {{firmName}}
Prepared by: {{senderName}}, {{legalEntity}}
Registration number: {{registrationNumber}}
Registered address: {{registeredAddress}}
Date: {{today}}
Our reference: {{reference}}
This proposal is open for acceptance until: [DATE]

## What you told us

[TWO OR THREE SENTENCES IN THE CLIENT'S OWN TERMS: HOW ENQUIRIES REACH THEM, WHERE IT GOES WRONG, WHAT THEY WANT INSTEAD. USE WHAT YOU HEARD ON THE DISCOVERY CALL, NOT ONLY THE FORM.]

From your enquiry: "{{mainProblem}}"

## What we propose

A Practice Operations Pilot for {{firmName}}, covering one workflow: [FIRST ENQUIRY TO OPEN MATTER, OR THE WORKFLOW AGREED ON THE CALL].

In short, {{outcome}}

## What you receive

{{deliverables}}

## Timeline

{{timeline}}

Proposed start: [DATE]. {{timelineNote}}

## What we need from you

{{responsibilities}}

## What is not included

{{outOfScope}}

## Fee

Pilot fee: {{proposalFee}}, fixed.
[SERVICE TAX: STATE WHETHER THE FEE INCLUDES OR EXCLUDES SERVICE TAX, OR THAT NONE APPLIES. CONFIRM WITH YOUR ACCOUNTANT.]
[PAYMENT TERMS: FOR EXAMPLE, HALF ON ACCEPTANCE AND HALF AT GO-LIVE. NOT YET APPROVED.]

Optional monthly support after the pilot: {{proposalMonthly}}. This is separate, and you may decline it now and decide later.

{{noShare}}

## After the pilot

{{afterwards}}

## How to accept

Reply to this proposal to say you would like to go ahead. We will then send a short scope of work for signature and agree confidentiality terms before the review begins.

[BEFORE SENDING: HAVE THE COMMERCIAL AND LEGAL TERMS REVIEWED. CHECK EVERY SQUARE BRACKET HAS BEEN REPLACED. THIS PROPOSAL DOES NOT INCLUDE ACCESS TO LAWGISTICS OS.]

{{disclaimer}}`,
} as const;
