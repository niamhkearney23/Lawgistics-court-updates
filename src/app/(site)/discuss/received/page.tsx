import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { PageHero, SectionHead } from "@/components/blocks";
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
    robots: { index: false, follow: false },
  };
}

export default async function ReceivedPage(props: PageProps<"/discuss/received">) {
  const reference = readReference((await props.searchParams).ref);
  const found = await isReceived(reference);

  if (!found) {
    return (
      <PageHero
        eyebrow="Enquiry reference"
        title="We could not find an enquiry with that reference"
        lede={
          <>
            This page confirms an enquiry for one day after it is sent, using the reference in its address. If you are not sure yours reached us,
            email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and we will pick it up from there.
          </>
        }
        actions={
          <>
            <Link href="/discuss" className="button">
              Go to the enquiry form
            </Link>
            <Link href="/" className={`arrow-link ${styles.tapLink}`}>
              Back to the home page
            </Link>
          </>
        }
      />
    );
  }

  return (
    <>
      <PageHero
        eyebrow="Enquiry received"
        title="We have your enquiry"
        lede="It is safely saved. There is nothing more you need to do for now."
        aside={
          <>
            <p className={styles.referenceLabel}>Your reference</p>
            <p className={`numeric ${styles.reference}`}>{reference}</p>
            <p className={`small muted ${styles.referenceNote}`}>Keep this. Quote it if you write to us about this enquiry.</p>
          </>
        }
      />

      <section className="section section--tight section--paper" aria-labelledby="next-title">
        <div className="wrap spread">
          <SectionHead eyebrow="From here" title="What happens next" id="next-title" />
          <div className="stack">
            <NextSteps />
            <p className="measure">
              To add something or correct a detail, email <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> and quote{" "}
              <span className="numeric">{reference}</span>.
            </p>
            <p className={styles.links}>
              <Link href="/pilot" className={`arrow-link ${styles.tapLink}`}>
                Read what the pilot covers
              </Link>
              <Link href="/" className={`arrow-link ${styles.tapLink}`}>
                Back to the home page
              </Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
