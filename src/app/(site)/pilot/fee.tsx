import { feeStatement } from "@/content/pilot";
import { about, enquiryReader } from "@/content/proof";
import { EnquiryLink } from "./enquiry-link";
import shared from "./shared.module.css";
import styles from "./fee.module.css";

/**
 * Short notes hung under the statement. The first-client sentence is the one fact a buyer should not have to find on
 * About (src/content/proof.ts), so it sits here, beside the fee. The reader note appears only once `people` holds
 * someone (src/content/proof.ts); until then the section says nothing about who reads an enquiry.
 */
export function Fee() {
  const reader = enquiryReader();
  const notes = [
    { label: "The price", text: feeStatement.whyNoPrice },
    { label: "What we do not take", text: feeStatement.noShare },
    { label: "Track record", text: about.firstClient },
    ...(reader ? [{ label: "Who you deal with", text: reader }] : []),
  ];
  return (
    <section className={`${shared.sec} ${shared.paper} ${styles.fee}`} data-section="fee" aria-labelledby="fee-title">
      <div className="lg-wrap">
        <h2 id="fee-title" className="lg-label">
          The fee
        </h2>

        {/* The basis of the fee, set as the largest thing in the section. There is no price here, and the page says so. */}
        <p className={styles.statement}>{feeStatement.basis}</p>

        <div className={styles.notes}>
          {notes.map((note) => (
            <div key={note.label} className={styles.note}>
              <p className="lg-label">{note.label}</p>
              <p className={styles.noteText}>{note.text}</p>
            </div>
          ))}
          <div className={styles.action}>
            <EnquiryLink />
          </div>
        </div>
      </div>
    </section>
  );
}
