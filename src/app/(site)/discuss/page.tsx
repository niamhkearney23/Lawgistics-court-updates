import type { Metadata } from "next";
import { pilot } from "@/content/pilot";
import { privacy } from "@/content/privacy";
import { site } from "@/content/site";
import { HONEYPOT_FIELD } from "@/lib/intake";
import { LIMITS } from "@/lib/validation";
import { EnquiryForm } from "./enquiry-form";
import { NextSteps, NextStepsBrief } from "./next-steps";
import styles from "./discuss.module.css";

export const metadata: Metadata = {
  title: "Discuss your practice",
  description: `Tell Lawgistics about your practice and the main thing you want fixed. We reply ${site.replyPromise} and, if the ${pilot.name} looks like a fit, arrange a ${site.firstCallLength} call.`,
  alternates: { canonical: "/discuss" },
};

/**
 * The enquiry page. It reads nothing from the request, so it is prerendered: the form picks up the
 * campaign details in the page's address for itself, in the browser.
 *
 * It is the end of the route the rest of the site draws: the headline, then the form as five parts on one
 * sheet, then what happens next. The only action on the page is the form's own Send button.
 */
export default function DiscussPage() {
  return (
    <>
      <section className={styles.hero} data-section="hero" aria-labelledby="discuss-title">
        <div className={`lg-wrap ${styles.heroIn}`}>
          <p className={`lg-label ${styles.kicker}`}>
            <span className="lg-swatch lg-swatch--live" aria-hidden="true" />
            Enquiry
          </p>
          <h1 id="discuss-title" className={`lg-display ${styles.title}`}>
            Discuss your practice
          </h1>
          <p className={styles.lede}>Tell us about your practice and the main thing you want fixed. We read every enquiry and reply {site.replyPromise}.</p>
          <NextStepsBrief />
        </div>
      </section>

      <div className={styles.sheet}>
        <div className={`lg-wrap ${styles.sheetIn}`}>
          <section className={styles.formCol} data-section="form" aria-labelledby="enquiry-title">
            <h2 id="enquiry-title" className="lg-vh">
              Your enquiry
            </h2>
            <EnquiryForm
              honeypotField={HONEYPOT_FIELD}
              consentWording={privacy.consentWording}
              limits={{
                name: LIMITS.name,
                firmName: LIMITS.firmName,
                email: LIMITS.email,
                phone: LIMITS.phone,
                toolsOther: LIMITS.toolsOther,
                mainProblem: LIMITS.mainProblem,
              }}
            />
          </section>

          <aside className={styles.next} data-section="next" aria-labelledby="next-title">
            <h2 id="next-title" className={styles.nextHead}>
              What happens next
            </h2>
            <NextSteps />
            <p className={styles.nextWrite}>
              If you would rather write, email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
            </p>
          </aside>
        </div>
      </div>
    </>
  );
}
