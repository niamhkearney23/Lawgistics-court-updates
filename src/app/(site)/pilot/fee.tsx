import { feeStatement } from "@/content/pilot";
import { EnquiryLink } from "./enquiry-link";
import shared from "./shared.module.css";
import styles from "./fee.module.css";

export function Fee() {
  return (
    <section className={`${shared.sec} ${shared.paper} ${styles.fee}`} data-section="fee" aria-labelledby="fee-title">
      <div className="lg-wrap">
        <h2 id="fee-title" className="lg-label">
          The fee
        </h2>

        {/* The basis of the fee, set as the largest thing in the section. There is no price here, and the page says why. */}
        <p className={styles.statement}>{feeStatement.basis}</p>

        <div className={styles.notes}>
          <div className={styles.note}>
            <p className="lg-label">Why there is no price here</p>
            <p className={styles.noteText}>{feeStatement.whyNoPrice}</p>
          </div>
          <div className={styles.note}>
            <p className="lg-label">What we do not take</p>
            <p className={styles.noteText}>{feeStatement.noShare}</p>
          </div>
          <div className={styles.action}>
            <EnquiryLink />
          </div>
        </div>
      </div>
    </section>
  );
}
