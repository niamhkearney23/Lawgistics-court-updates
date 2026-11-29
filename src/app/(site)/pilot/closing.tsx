import { closing } from "@/content/home";
import { EnquiryLink } from "./enquiry-link";
import shared from "./shared.module.css";
import styles from "./closing.module.css";

/** The way in. A wall with a door in it, and the live route coming through the door to the one action. */
export function Closing() {
  return (
    <section className={`${shared.sec} ${shared.paper} ${styles.cta}`} data-section="cta" aria-labelledby="cta-title">
      <div className="lg-wrap">
        <div className={styles.wall} aria-hidden="true">
          <span className={styles.door} />
          <span className={styles.bar} />
        </div>

        <div className={styles.in}>
          <div className={styles.run}>
            <span className={styles.route} aria-hidden="true" />
            <h2 id="cta-title" className={styles.title}>
              Start with a conversation about your practice.
            </h2>
            <p className={styles.body}>{closing.body}</p>
            <div className={styles.action}>
              <EnquiryLink live large className={styles.button} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
