import { blockStyles } from "@/components/blocks";
import { site } from "@/content/site";

/**
 * What happens after an enquiry is sent, shown beside the form and again on the confirmation page.
 *
 * Every step restates a promise the site already makes: the reply time and the length of the first call
 * (src/content/site.ts), no mailing list (src/content/privacy.ts), and a fixed fee quoted in writing before
 * any work starts (src/content/pilot.ts). If one of those changes, change the wording here with it.
 */
const STEPS = [
  {
    lead: "We read it",
    body: "Your enquiry goes to the people at Lawgistics who handle enquiries. It is not added to a mailing list.",
  },
  {
    lead: `We reply ${site.replyPromise}`,
    body: "By email, to the address in your enquiry.",
  },
  {
    lead: `A ${site.firstCallLength} call`,
    body: "If the pilot looks like it could suit your practice, we arrange a call.",
  },
  {
    lead: "A written proposal, if it fits",
    body: "You receive a proposal with a fixed fee, quoted in writing before any work starts. If the pilot is not right for you, we say so.",
  },
] as const;

export function NextSteps() {
  return (
    <ol className="ruled">
      {STEPS.map((step) => (
        <li key={step.lead} className={blockStyles.row}>
          <span className={blockStyles.rowLead}>{step.lead}</span>
          <span className={blockStyles.rowBody}>{step.body}</span>
        </li>
      ))}
    </ol>
  );
}
