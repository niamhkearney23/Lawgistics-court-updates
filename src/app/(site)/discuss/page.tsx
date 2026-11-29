import type { Metadata } from "next";
import { PageHero, blockStyles } from "@/components/blocks";
import { pilot } from "@/content/pilot";
import { privacy } from "@/content/privacy";
import { site } from "@/content/site";
import { HONEYPOT_FIELD } from "@/lib/intake";
import { LIMITS } from "@/lib/validation";
import { EnquiryForm } from "./enquiry-form";
import { NextSteps } from "./next-steps";
import styles from "./discuss.module.css";

export const metadata: Metadata = {
  title: "Discuss your practice",
  description: `Tell Lawgistics about your practice and the main thing you want fixed. We reply ${site.replyPromise} and, if the ${pilot.name} looks like a fit, arrange a ${site.firstCallLength} call.`,
  alternates: { canonical: "/discuss" },
};

/**
 * The enquiry page. It reads nothing from the request, so it is prerendered: the form picks up the
 * campaign details in the page's address for itself, in the browser.
 */
export default function DiscussPage() {
  return (
    <>
      <PageHero
        eyebrow="Enquiry"
        title="Discuss your practice"
        lede={
          <>
            Tell us about your practice and the main thing you want fixed. We read every enquiry and reply {site.replyPromise}.
          </>
        }
      />

      <section className="section section--tight section--paper" aria-labelledby="enquiry-title">
        <div className="wrap spread spread--wide-left">
          <div>
            <h2 id="enquiry-title" className={blockStyles.asideTitle}>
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
          </div>

          <aside className={styles.next} aria-labelledby="next-title">
            <h2 id="next-title" className={blockStyles.asideTitle}>
              What happens next
            </h2>
            <NextSteps />
            <p className={styles.nextWrite}>
              If you would rather write, email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}
