import { feeStatement } from "@/content/pilot";
import { enquiryReader } from "@/content/proof";
import { site } from "@/content/site";
import styles from "./discuss.module.css";

/**
 * What happens after an enquiry is sent, drawn as a route and shown beside the form and again on the
 * confirmation page.
 *
 * Every step restates a promise the site already makes: the reply time and the length of the first call
 * (src/content/site.ts), no mailing list (src/content/privacy.ts), and the fee timing, which is read from
 * src/content/pilot.ts so it cannot drift from the offer page. If one of those changes, change the wording here with it.
 *
 * The first step names who reads an enquiry once the owner has supplied `people` (src/content/proof.ts). Until then
 * it says "the people at Lawgistics who handle enquiries", as it always has.
 */
const STEPS = [
  {
    lead: "We read it",
    short: "We read it",
    body: `${enquiryReader() ?? "Your enquiry goes to the people at Lawgistics who handle enquiries."} It is not added to a mailing list.`,
  },
  {
    lead: `We reply ${site.replyPromise}`,
    short: `We reply ${site.replyPromise}`,
    body: "By email, to the address in your enquiry.",
  },
  {
    lead: `A ${site.firstCallLength} call`,
    short: `A ${site.firstCallLength} call, if the pilot could suit you`,
    body: "If the pilot looks like it could suit your practice, we arrange a call.",
  },
  {
    lead: "A written proposal, if it fits",
    short: "A written proposal, if it fits",
    body: `${feeStatement.basis} If the pilot is not right for you, we say so.`,
  },
] as const;

/**
 * The same four steps in one line each, for a phone, above the form: a visitor deciding whether to fill in
 * five parts should know what follows before they start. The full version, with its detail, stays below the form.
 * Hidden from 40rem up, where the route in the margin or across the page is already in view.
 */
export function NextStepsBrief() {
  return (
    <div className={styles.brief}>
      <p className={`lg-label ${styles.briefLabel}`} id="brief-label">
        After you send it
      </p>
      <ol className={styles.briefList} aria-labelledby="brief-label">
        {STEPS.map((step, index) => (
          <li key={step.lead} className={`${styles.briefStop} ${index === STEPS.length - 1 ? styles.briefEnd : ""}`}>
            {step.short}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * `margin` is the route beside the form: down the page on a phone and on a desktop, across it on a tablet.
 * `across` is the route on the confirmation page: down on a phone, across everywhere else.
 * `sent` adds the stop the route has already reached, for the confirmation page, where it is true.
 */
export function NextSteps({ variant = "margin", sent = false }: { variant?: "margin" | "across"; sent?: boolean }) {
  // The number of stops sets how many columns the route has when it runs across the page.
  const count = sent ? styles.fiveStops : styles.fourStops;
  return (
    <ol className={`${styles.route} ${count} ${variant === "across" ? styles.routeAcross : styles.routeMargin}`}>
      {sent ? (
        <li className={`${styles.stop} ${styles.stopNow}`}>
          <span className={styles.mark} aria-hidden="true" />
          <span className={styles.stopLead}>Sent</span>
          <span className={styles.stopBody}>Your enquiry is saved.</span>
        </li>
      ) : null}
      {STEPS.map((step, index) => (
        <li key={step.lead} className={`${styles.stop} ${index === STEPS.length - 1 ? styles.stopEnd : ""}`}>
          <span className={styles.mark} aria-hidden="true" />
          <span className={styles.stopLead}>{step.lead}</span>
          <span className={styles.stopBody}>{step.body}</span>
        </li>
      ))}
    </ol>
  );
}
