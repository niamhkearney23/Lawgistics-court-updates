import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { site } from "@/content/site";
import { wasRecentlyReceived } from "@/lib/intake";
import { NextSteps } from "../next-steps";
import styles from "../discuss.module.css";

/**
 * The confirmation page. It says an enquiry was received only when the database, asked on this request,
 * holds an enquiry with this reference saved within the last day. A missing, mistyped or older reference
 * gets a page that claims nothing either way. If the database cannot be asked, the error is left to reach
 * the site's error page: a failure to check is never shown as a confirmation.
 */
export const dynamic = "force-dynamic";

/** One lookup per request, shared by the page title and the page. */
const isReceived = cache((reference: string) => wasRecentlyReceived(reference));

/** `ref` can be missing, or given more than once. The first value is the one that counts. */
function readReference(value: string | string[] | undefined): string {
  const first = Array.isArray(value) ? value[0] : value;
  return (first ?? "").trim().toUpperCase();
}

export async function generateMetadata(props: PageProps<"/discuss/received">): Promise<Metadata> {
  const reference = readReference((await props.searchParams).ref);
  // The page makes the same lookup and lets a failure through to the error page. Here a failure only
  // means the title stays neutral.
  const found = await isReceived(reference).catch(() => null);
  return {
    title: found === null ? "Your enquiry" : found ? "We have your enquiry" : "Enquiry reference not found",
    description: "The reference for an enquiry sent to Lawgistics.",
    robots: { index: false, follow: false },
  };
}

export default async function ReceivedPage(props: PageProps<"/discuss/received">) {
  const reference = readReference((await props.searchParams).ref);
  const found = await isReceived(reference);

  if (!found) {
    return (
      <section className={`${styles.hero} ${styles.missing}`} data-section="hero" aria-labelledby="received-title">
        <div className={`lg-wrap ${styles.heroIn}`}>
          <p className={`lg-label ${styles.kicker}`}>Enquiry reference</p>
          <h1 id="received-title" className={`lg-display ${styles.title} ${styles.titleQuiet}`}>
            We could not find an enquiry
          </h1>
          <p className={styles.lede}>
            This page confirms an enquiry for one day after it is sent, using the reference in its address. If you are not sure yours reached us,
            email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and we will pick it up from there.
          </p>
          <div className={styles.actions}>
            <Link href="/discuss" className="lg-btn" data-cta="enquiry">
              Go to the enquiry form
            </Link>
            <Link href="/" className="lg-link">
              Back to the home page
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className={`${styles.hero} ${styles.received}`} data-section="hero" aria-labelledby="received-title">
        <div className={`lg-wrap ${styles.heroIn}`}>
          <p className={`lg-label ${styles.kicker}`}>
            <span className="lg-swatch lg-swatch--live" aria-hidden="true" />
            Enquiry received
          </p>
          <h1 id="received-title" className={`lg-display ${styles.receivedTitle}`}>
            We have your enquiry
          </h1>
          <p className={`${styles.lede} ${styles.receivedLede}`}>
            Your enquiry is saved. There is nothing more you need to do for now. We do not send an automatic confirmation email, so keep the
            reference below.
          </p>
        </div>
      </section>

      <section className={styles.plate} data-section="reference" aria-labelledby="reference-title">
        <div className="lg-wrap">
          <div className={styles.plateIn}>
            <h2 id="reference-title" className={`lg-label ${styles.plateLabel}`}>
              Your reference
            </h2>
            <p className={styles.refValue}>{reference}</p>
            <p className={styles.plateNote}>
              Keep this reference. You can quote it to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> at any time.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.after} data-section="next" aria-labelledby="next-title">
        <div className="lg-wrap">
          <h2 id="next-title" className={`lg-display ${styles.afterTitle}`}>
            What happens next
          </h2>
          <NextSteps variant="across" sent />
        </div>
      </section>

      <section className={styles.closing} data-section="contact" aria-label="Adding to your enquiry">
        <div className="lg-wrap">
          <div className={styles.closingIn}>
            <p className={styles.closingText}>
              To add something or correct a detail, email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and quote{" "}
              <span className={styles.reference}>{reference}</span>.
            </p>
            <div className={styles.links}>
              <Link href="/pilot" className="lg-link">
                Read what the pilot covers
              </Link>
              <Link href="/" className="lg-link">
                Back to the home page
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
